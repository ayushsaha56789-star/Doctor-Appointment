package com.mediease.schedule;

import com.mediease.activity.ActivityLog;
import com.mediease.availability.SlotEngine;
import com.mediease.availability.TimeRange;
import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import com.mediease.common.time.ClinicTime;
import com.mediease.doctor.DoctorRef;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A doctor's weekly hours, days off and booking settings, checked as the app's availability page
 * checks them. Days off do not cancel bookings already on them: the page shows how many there are.
 */
@Service
public class ScheduleService {

    public static final Set<Integer> SLOT_MINUTES = Set.of(15, 20, 30);
    static final int MAX_RANGES_A_DAY = 8;
    static final int MAX_DAYS_AHEAD = 365;

    private static final Pattern START = Pattern.compile("([01]\\d|2[0-3]):[0-5]\\d");
    private static final Pattern END = Pattern.compile("([01]\\d|2[0-3]):[0-5]\\d|24:00");

    private final ScheduleRepository repo;
    private final ActivityLog activity;
    private final Clock clock;

    ScheduleService(ScheduleRepository repo, ActivityLog activity, Clock clock) {
        this.repo = repo;
        this.activity = activity;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public ScheduleView get(DoctorRef me) {
        return view(me);
    }

    /** Replaces the hours and settings. Ranges are kept in order and days with none are left out. */
    @Transactional
    public ScheduleView save(DoctorRef me, ScheduleRequest in) {
        ScheduleRepository.Settings current = repo.find(me.id()).orElseThrow(ScheduleService::notFound);
        Map<String, String> errors = new LinkedHashMap<>();
        if (!SLOT_MINUTES.contains(in.slotMinutes())) {
            errors.put("slotMinutes", "Choose 15, 20 or 30 minutes.");
        }
        int slot = SLOT_MINUTES.contains(in.slotMinutes()) ? in.slotMinutes() : 15;
        Map<String, List<TimeRange>> schedule = weeklyHours(in.schedule(), slot, errors);
        LocalDate today = ClinicTime.today(clock, current.zone());
        TreeSet<LocalDate> blocked = new TreeSet<>();
        for (LocalDate date : in.blockedDates()) {
            if (date == null) {
                errors.putIfAbsent("blockedDates", "Pick each day off.");
            } else if (date.isAfter(today.plusDays(MAX_DAYS_AHEAD))) {
                errors.putIfAbsent("blockedDates", "Pick days off within the next year.");
            } else if (!date.isBefore(today)) {
                blocked.add(date);
            }
        }
        if (!errors.isEmpty()) {
            throw ApiException.invalidFields(errors);
        }
        if (!repo.update(me.id(), schedule, slot, List.copyOf(blocked), in.instantBooking(), in.acceptingNewPatients(),
                in.version())) {
            throw new ApiException(ErrorCode.CONFLICT);
        }
        activity.record(me.actor(), "doctor.updated", me.name(), "Hours and booking settings", ActivityLog.Level.INFO);
        return view(me);
    }

    private ScheduleView view(DoctorRef me) {
        ScheduleRepository.Settings s = repo.find(me.id()).orElseThrow(ScheduleService::notFound);
        LocalDate today = ClinicTime.today(clock, s.zone());
        List<LocalDate> upcoming = s.blockedDates().stream().filter(d -> !d.isBefore(today)).sorted().distinct().toList();
        return new ScheduleView(s.schedule(), s.slotMinutes(), upcoming, s.instantBooking(), s.acceptingNewPatients(),
                leave(me.id(), upcoming), s.version());
    }

    /** The days off as runs of consecutive days, each with the bookings still on it. */
    private List<LeaveRun> leave(String doctorId, List<LocalDate> days) {
        if (days.isEmpty()) {
            return List.of();
        }
        Map<LocalDate, Integer> held = repo.heldByDate(doctorId, days.getFirst(), days.getLast());
        List<LeaveRun> runs = new ArrayList<>();
        LocalDate from = days.getFirst();
        LocalDate to = from;
        int count = held.getOrDefault(from, 0);
        for (LocalDate day : days.subList(1, days.size())) {
            if (!day.equals(to.plusDays(1))) {
                runs.add(run(from, to, count));
                from = day;
                count = 0;
            }
            to = day;
            count += held.getOrDefault(day, 0);
        }
        runs.add(run(from, to, count));
        return runs;
    }

    private static LeaveRun run(LocalDate from, LocalDate to, int held) {
        return new LeaveRun(from, to, (int) (to.toEpochDay() - from.toEpochDay()) + 1, held);
    }

    /**
     * Checks weekly hours as the doctor's schedule page sends them, putting each problem in
     * {@code errors} under {@code schedule.<day>[<index>]}. Returns the hours to store: days with
     * no hours left out, each day's ranges in order. Also used by the admin doctor form.
     */
    public static Map<String, List<TimeRange>> weeklyHours(Map<String, List<HoursRange>> in, int slot,
                                                           Map<String, String> errors) {
        List<String> days = SlotEngine.dayKeys();
        for (String day : in.keySet()) {
            if (!days.contains(day)) {
                errors.putIfAbsent("schedule", "Use the days mon to sun.");
            }
        }
        Map<String, List<TimeRange>> out = new LinkedHashMap<>();
        for (String day : days) {
            List<HoursRange> ranges = in.get(day);
            if (ranges == null || ranges.isEmpty()) {
                continue;
            }
            if (ranges.size() > MAX_RANGES_A_DAY) {
                errors.put("schedule." + day, "Use at most " + MAX_RANGES_A_DAY + " ranges a day.");
                continue;
            }
            List<int[]> checked = new ArrayList<>();
            for (int i = 0; i < ranges.size(); i++) {
                String field = "schedule." + day + "[" + i + "]";
                HoursRange r = ranges.get(i);
                String problem = problem(r, slot);
                if (problem != null) {
                    errors.put(field, problem);
                    continue;
                }
                int start = minutes(r.start());
                int end = minutes(r.end());
                if (checked.stream().anyMatch(c -> start < c[1] && c[0] < end)) {
                    errors.put(field, "These hours overlap another range on this day.");
                    continue;
                }
                checked.add(new int[] {start, end});
            }
            out.put(day, checked.stream()
                    .sorted(Comparator.comparingInt(c -> c[0]))
                    .map(c -> new TimeRange(text(c[0]), text(c[1])))
                    .toList());
        }
        return out;
    }

    private static String problem(HoursRange r, int slot) {
        if (r == null || r.start() == null || r.end() == null || r.start().isEmpty() || r.end().isEmpty()) {
            return "Enter both times.";
        }
        if (!START.matcher(r.start()).matches() || !END.matcher(r.end()).matches()) {
            return "Enter times as HH:mm, like 09:30.";
        }
        int start = minutes(r.start());
        int end = minutes(r.end());
        if (end <= start) {
            return "End time must be after the start time.";
        }
        if (end - start < slot) {
            return "A range must fit at least one " + slot + "-minute slot.";
        }
        return null;
    }

    private static int minutes(String hhmm) {
        return Integer.parseInt(hhmm.substring(0, 2)) * 60 + Integer.parseInt(hhmm.substring(3, 5));
    }

    private static String text(int minutes) {
        return "%02d:%02d".formatted(minutes / 60, minutes % 60);
    }

    private static ApiException notFound() {
        return ApiException.notFound("Doctor not found.", "डॉक्टर नहीं मिला।");
    }
}

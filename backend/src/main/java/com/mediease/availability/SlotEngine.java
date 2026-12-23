package com.mediease.availability;

import com.mediease.common.time.ClinicTime;
import com.mediease.policy.Policies;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.TreeSet;

/**
 * The slot rules of the prototype's {@code DoctorService}, as pure functions of a doctor's
 * calendar, the appointments that hold time, and the current instant:
 * <ul>
 *   <li>A day's slots start at each working range's start and step by the slot length while the
 *       whole slot fits in the range. Leave dates have none.</li>
 *   <li>A slot is <em>booked</em> when a pending or confirmed appointment overlaps it, and
 *       <em>past</em> when it starts less than {@value Policies#MIN_LEAD_MINUTES} minutes from now.</li>
 * </ul>
 * Dates and times are wall-clock in the hospital's zone; comparisons use instants.
 */
public final class SlotEngine {

    private static final String[] DAY_KEYS = {"mon", "tue", "wed", "thu", "fri", "sat", "sun"};
    private static final DateTimeFormatter HH_MM = DateTimeFormatter.ofPattern("HH:mm");

    private SlotEngine() {
    }

    /** {@code mon} to {@code sun}, the keys of a weekly schedule. */
    public static String dayKey(LocalDate date) {
        return DAY_KEYS[date.getDayOfWeek().getValue() - 1];
    }

    /** The weekday keys in calendar order. */
    public static List<String> dayKeys() {
        return List.of(DAY_KEYS);
    }

    /** Start times the doctor works on a date, in order (none on days off and leave). */
    public static List<LocalTime> grid(DoctorCalendar calendar, LocalDate date) {
        if (calendar.blockedDates().contains(date)) {
            return List.of();
        }
        int step = calendar.slotMinutes();
        TreeSet<Integer> starts = new TreeSet<>();
        for (TimeRange range : calendar.schedule().getOrDefault(dayKey(date), List.of())) {
            int end = minutes(range.end());
            for (int t = minutes(range.start()); t + step <= end; t += step) {
                starts.add(t);
            }
        }
        return starts.stream().map(t -> LocalTime.of(t / 60, t % 60)).toList();
    }

    /**
     * Every slot on a date with its state. The hold of {@code ignoreAppointmentId}, when given, does
     * not count, so an appointment being rescheduled does not block its own time.
     */
    public static List<Slot> slots(DoctorCalendar calendar, LocalDate date, List<Hold> holds, Instant now,
                                   String ignoreAppointmentId) {
        Instant earliest = now.plus(Duration.ofMinutes(Policies.MIN_LEAD_MINUTES));
        Duration length = Duration.ofMinutes(calendar.slotMinutes());
        List<Slot> out = new ArrayList<>();
        for (LocalTime time : grid(calendar, date)) {
            Instant start = ClinicTime.at(date, time, calendar.zone());
            Instant end = start.plus(length);
            boolean booked = holds.stream()
                    .anyMatch(h -> !h.appointmentId().equals(ignoreAppointmentId) && h.overlaps(start, end));
            boolean past = start.isBefore(earliest);
            out.add(new Slot(date, time.format(HH_MM), periodOf(time), !booked && !past,
                    booked ? "booked" : past ? "past" : null));
        }
        return out;
    }

    public static int freeCount(DoctorCalendar calendar, LocalDate date, List<Hold> holds, Instant now) {
        return (int) slots(calendar, date, holds, now, null).stream().filter(Slot::available).count();
    }

    /** One entry per day from {@code from}, for calendars. */
    public static List<DayAvailability> availability(DoctorCalendar calendar, LocalDate from, int days,
                                                     List<Hold> holds, Instant now) {
        List<DayAvailability> out = new ArrayList<>(days);
        for (int i = 0; i < days; i++) {
            LocalDate date = from.plusDays(i);
            boolean working = !grid(calendar, date).isEmpty();
            out.add(new DayAvailability(date, working, working ? freeCount(calendar, date, holds, now) : 0));
        }
        return out;
    }

    /** The first {@code count} free slots in the {@code days} days from {@code from}. */
    public static List<Slot> nextSlots(DoctorCalendar calendar, LocalDate from, int days, int count,
                                       List<Hold> holds, Instant now) {
        List<Slot> out = new ArrayList<>(count);
        for (int i = 0; i < days && out.size() < count; i++) {
            for (Slot slot : slots(calendar, from.plusDays(i), holds, now, null)) {
                if (slot.available()) {
                    out.add(slot);
                    if (out.size() == count) {
                        break;
                    }
                }
            }
        }
        return out;
    }

    public static Optional<Slot> nextSlot(DoctorCalendar calendar, LocalDate from, int days, List<Hold> holds,
                                          Instant now) {
        return nextSlots(calendar, from, days, 1, holds, now).stream().findFirst();
    }

    /** {@code morning} before 12:00, {@code afternoon} before 17:00, otherwise {@code evening}. */
    public static String periodOf(LocalTime time) {
        int hour = time.getHour();
        return hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
    }

    /** Minutes since midnight of {@code HH:mm}; {@code 24:00} is the end of the day. */
    static int minutes(String hhmm) {
        int colon = hhmm.indexOf(':');
        if (colon < 1) {
            throw new IllegalArgumentException("Not HH:mm: " + hhmm);
        }
        int value = Integer.parseInt(hhmm.substring(0, colon)) * 60 + Integer.parseInt(hhmm.substring(colon + 1));
        if (value < 0 || value > 24 * 60) {
            throw new IllegalArgumentException("Not a time of day: " + hhmm);
        }
        return value;
    }
}

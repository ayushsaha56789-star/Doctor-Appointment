package com.mediease.availability;

import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import com.mediease.common.time.ClinicTime;
import com.mediease.policy.Policies;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * Free slots of active doctors, computed from the database: the doctor's calendar, the
 * appointments that hold time, and the booking window (today and the next
 * {@value Policies#BOOKING_WINDOW_DAYS} - 1 days in the hospital's zone).
 */
@Service
public class AvailabilityService {

    private final JdbcClient jdbc;
    private final DoctorCalendars calendars;
    private final Clock clock;

    AvailabilityService(JdbcClient jdbc, DoctorCalendars calendars, Clock clock) {
        this.jdbc = jdbc;
        this.calendars = calendars;
        this.clock = clock;
    }

    /** The calendar of an active doctor, or 404. */
    public DoctorCalendar calendar(String doctorId) {
        return calendars.find(doctorId).orElseThrow(AvailabilityService::doctorNotFound);
    }

    /** Every slot of an active doctor on a date inside the booking window. */
    public List<Slot> slots(String doctorId, LocalDate date) {
        return slots(doctorId, date, null);
    }

    /**
     * As {@link #slots(String, LocalDate)}, with the time held by {@code ignoreAppointmentId} counted
     * as free, so an appointment can be moved within or next to its own slot.
     */
    public List<Slot> slots(String doctorId, LocalDate date, String ignoreAppointmentId) {
        DoctorCalendar calendar = calendar(doctorId);
        checkInWindow(calendar.zone(), date, "date");
        return SlotEngine.slots(calendar, date, holds(List.of(doctorId)).getOrDefault(doctorId, List.of()),
                clock.instant(), ignoreAppointmentId);
    }

    /**
     * Per-day summary from {@code from} (default today) for up to {@code days} days, stopping at the
     * end of the booking window.
     */
    public List<DayAvailability> availability(String doctorId, LocalDate from, int days) {
        DoctorCalendar calendar = calendar(doctorId);
        LocalDate today = ClinicTime.today(clock, calendar.zone());
        LocalDate start = from == null ? today : from;
        checkInWindow(calendar.zone(), start, "from");
        LocalDate last = today.plusDays(Policies.BOOKING_WINDOW_DAYS - 1L);
        int count = (int) Math.min(days, ChronoUnit.DAYS.between(start, last) + 1);
        return SlotEngine.availability(calendar, start, count,
                holds(List.of(doctorId)).getOrDefault(doctorId, List.of()), clock.instant());
    }

    /** The next {@code count} free slots in the booking window. */
    public List<Slot> nextSlots(String doctorId, int count) {
        DoctorCalendar calendar = calendar(doctorId);
        return board(List.of(calendar)).nextSlots(doctorId, count);
    }

    /** Availability of many doctors at once, with one query for their appointments. */
    public Board board(Collection<DoctorCalendar> doctors) {
        Map<String, DoctorCalendar> byId = new HashMap<>();
        doctors.forEach(c -> byId.put(c.doctorId(), c));
        return new Board(byId, holds(byId.keySet()), clock.instant());
    }

    /** Throws when {@code date} is before today or after the booking window in {@code zone}. */
    public void checkInWindow(ZoneId zone, LocalDate date, String field) {
        LocalDate today = ClinicTime.today(clock, zone);
        if (date.isBefore(today)) {
            throw ApiException.invalidFields(Map.of(field, "Pick today or a later date."));
        }
        if (date.isAfter(today.plusDays(Policies.BOOKING_WINDOW_DAYS - 1L))) {
            throw new ApiException(ErrorCode.TOO_FAR);
        }
    }

    /**
     * Pending and confirmed appointments of the doctors that end after a day ago and start before
     * the end of the booking window (with a day to spare for any time zone).
     */
    Map<String, List<Hold>> holds(Collection<String> doctorIds) {
        if (doctorIds.isEmpty()) {
            return Map.of();
        }
        Instant now = clock.instant();
        Map<String, List<Hold>> out = new HashMap<>();
        jdbc.sql("""
                        select id, doctor_id, starts_at, ends_at
                          from appointments
                         where doctor_id in (:doctors) and status in (:holding)
                           and ends_at > :from and starts_at < :to
                         order by starts_at
                        """)
                .param("doctors", doctorIds)
                .param("holding", Policies.HOLDS_SLOT)
                .param("from", Timestamp.from(now.minus(Duration.ofDays(1))))
                .param("to", Timestamp.from(now.plus(Duration.ofDays(Policies.BOOKING_WINDOW_DAYS + 1L))))
                .query((rs, n) -> {
                    Hold hold = new Hold(rs.getString("id"),
                            rs.getObject("starts_at", OffsetDateTime.class).toInstant(),
                            rs.getObject("ends_at", OffsetDateTime.class).toInstant());
                    out.computeIfAbsent(rs.getString("doctor_id"), k -> new ArrayList<>()).add(hold);
                    return hold;
                })
                .list();
        return out;
    }

    static ApiException doctorNotFound() {
        return ApiException.notFound("Doctor not found.", "डॉक्टर नहीं मिले।");
    }

    /**
     * A snapshot of several doctors' availability at one instant. Next slots are computed once per
     * doctor, so sorting by availability does not repeat the work.
     */
    public static final class Board {

        private final Map<String, DoctorCalendar> calendars;
        private final Map<String, List<Hold>> holds;
        private final Instant now;
        private final Map<String, Optional<Slot>> next = new HashMap<>();

        Board(Map<String, DoctorCalendar> calendars, Map<String, List<Hold>> holds, Instant now) {
            this.calendars = calendars;
            this.holds = holds;
            this.now = now;
        }

        /** Today in the doctor's hospital zone. */
        public LocalDate today(String doctorId) {
            return LocalDate.ofInstant(now, calendar(doctorId).zone());
        }

        public Optional<Slot> nextSlot(String doctorId) {
            return next.computeIfAbsent(doctorId, id -> nextSlots(id, 1).stream().findFirst());
        }

        public List<Slot> nextSlots(String doctorId, int count) {
            return SlotEngine.nextSlots(calendar(doctorId), today(doctorId), Policies.SLOT_SEARCH_DAYS, count,
                    holdsOf(doctorId), now);
        }

        /** Whether the doctor has a free slot on any of {@code days} days from {@code offset} days after today. */
        public boolean hasFreeSlot(String doctorId, int offset, int days) {
            DoctorCalendar calendar = calendar(doctorId);
            LocalDate from = today(doctorId).plusDays(offset);
            for (int i = 0; i < days; i++) {
                if (SlotEngine.freeCount(calendar, from.plusDays(i), holdsOf(doctorId), now) > 0) {
                    return true;
                }
            }
            return false;
        }

        /** The instant of the next free slot, or {@link Instant#MAX} when there is none. */
        public Instant nextSlotStart(String doctorId) {
            return nextSlot(doctorId)
                    .map(s -> ClinicTime.at(s.date(), LocalTime.parse(s.time()), calendar(doctorId).zone()))
                    .orElse(Instant.MAX);
        }

        private DoctorCalendar calendar(String doctorId) {
            DoctorCalendar calendar = calendars.get(doctorId);
            if (calendar == null) {
                throw new IllegalArgumentException("Not on this board: " + doctorId);
            }
            return calendar;
        }

        private List<Hold> holdsOf(String doctorId) {
            return holds.getOrDefault(doctorId, List.of());
        }
    }
}

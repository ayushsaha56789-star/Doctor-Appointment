package com.mediease.schedule;

import com.mediease.availability.DoctorCalendars;
import com.mediease.availability.TimeRange;
import com.mediease.common.db.DbJson;
import java.sql.Array;
import java.sql.Date;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** A doctor's hours and booking settings, in plain SQL. */
@Repository
class ScheduleRepository {

    private final JdbcClient jdbc;
    private final DbJson json;
    private final DoctorCalendars calendars;

    ScheduleRepository(JdbcClient jdbc, DbJson json, DoctorCalendars calendars) {
        this.jdbc = jdbc;
        this.json = json;
        this.calendars = calendars;
    }

    record Settings(Map<String, List<TimeRange>> schedule, int slotMinutes, List<LocalDate> blockedDates,
                    boolean instantBooking, boolean acceptingNewPatients, ZoneId zone, long version) {
    }

    Optional<Settings> find(String doctorId) {
        return jdbc.sql("""
                        select d.schedule, d.slot_minutes, d.blocked_dates, d.instant_booking, d.accepting_new_patients,
                               d.version, h.time_zone
                          from doctors d
                          join hospitals h on h.id = d.hospital_id
                         where d.id = :id""")
                .param("id", doctorId)
                .query((rs, n) -> new Settings(calendars.schedule(rs.getString("schedule")), rs.getInt("slot_minutes"),
                        dates(rs.getArray("blocked_dates")), rs.getBoolean("instant_booking"),
                        rs.getBoolean("accepting_new_patients"), ZoneId.of(rs.getString("time_zone")),
                        rs.getLong("version")))
                .optional();
    }

    /** False when {@code version} is given and the doctor's row has moved on. */
    boolean update(String doctorId, Map<String, List<TimeRange>> schedule, int slotMinutes, List<LocalDate> blocked,
                   boolean instantBooking, boolean acceptingNewPatients, Long version) {
        return jdbc.sql("""
                        update doctors
                           set schedule = %s, slot_minutes = :slot, blocked_dates = cast(%s as date[]),
                               instant_booking = :instant, accepting_new_patients = :accepting, version = version + 1
                         where id = :id""".formatted(DbJson.jsonb("schedule"), DbJson.textArray("blocked"))
                        + (version == null ? "" : " and version = :version"))
                .param("id", doctorId)
                .param("schedule", json.write(schedule))
                .param("slot", slotMinutes)
                .param("blocked", json.write(blocked.stream().map(LocalDate::toString).toList()))
                .param("instant", instantBooking)
                .param("accepting", acceptingNewPatients)
                .param("version", version)
                .update() == 1;
    }

    /** Requested or confirmed bookings by date, between the two dates. */
    Map<LocalDate, Integer> heldByDate(String doctorId, LocalDate from, LocalDate to) {
        Map<LocalDate, Integer> out = new HashMap<>();
        jdbc.sql("""
                        select date, count(*) as held from appointments
                         where doctor_id = :doctor and status in ('pending', 'confirmed') and date between :from and :to
                         group by date""")
                .param("doctor", doctorId)
                .param("from", from)
                .param("to", to)
                .query((rs, n) -> Map.entry(rs.getDate("date").toLocalDate(), rs.getInt("held")))
                .list()
                .forEach(e -> out.put(e.getKey(), e.getValue()));
        return out;
    }

    private static List<LocalDate> dates(Array array) throws java.sql.SQLException {
        if (array == null) {
            return List.of();
        }
        List<LocalDate> out = new ArrayList<>();
        for (Object value : (Object[]) array.getArray()) {
            out.add(((Date) value).toLocalDate());
        }
        return out;
    }
}

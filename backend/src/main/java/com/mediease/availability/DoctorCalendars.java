package com.mediease.availability;

import java.sql.Array;
import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/** Reads doctors' calendars: {@code doctors.schedule}, slot length and leave, and the hospital's zone. */
@Component
public class DoctorCalendars {

    private static final TypeReference<Map<String, List<TimeRange>>> SCHEDULE = new TypeReference<>() {
    };

    private final JdbcClient jdbc;
    private final JsonMapper jsonMapper;

    DoctorCalendars(JdbcClient jdbc, JsonMapper jsonMapper) {
        this.jdbc = jdbc;
        this.jsonMapper = jsonMapper;
    }

    /** The calendar of an active doctor. */
    public Optional<DoctorCalendar> find(String doctorId) {
        return jdbc.sql("""
                        select d.id, d.schedule, d.slot_minutes, d.blocked_dates, h.time_zone
                          from doctors d
                          join hospitals h on h.id = d.hospital_id
                         where d.id = :id and d.status = 'active'
                        """)
                .param("id", doctorId)
                .query((rs, n) -> read(rs))
                .optional();
    }

    /**
     * A calendar from a result set with the columns {@code id}, {@code schedule}, {@code slot_minutes},
     * {@code blocked_dates} and {@code time_zone}.
     */
    public DoctorCalendar read(ResultSet rs) throws SQLException {
        return new DoctorCalendar(rs.getString("id"), schedule(rs.getString("schedule")), rs.getInt("slot_minutes"),
                dates(rs.getArray("blocked_dates")), ZoneId.of(rs.getString("time_zone")));
    }

    /** A weekly schedule from its JSON, with the days in calendar order. */
    public Map<String, List<TimeRange>> schedule(String json) {
        Map<String, List<TimeRange>> parsed = jsonMapper.readValue(json, SCHEDULE);
        Map<String, List<TimeRange>> ordered = new LinkedHashMap<>();
        for (String day : SlotEngine.dayKeys()) {
            List<TimeRange> ranges = parsed.get(day);
            if (ranges != null) {
                ordered.put(day, List.copyOf(ranges));
            }
        }
        return ordered;
    }

    static Set<LocalDate> dates(Array array) throws SQLException {
        if (array == null) {
            return Set.of();
        }
        Set<LocalDate> out = new HashSet<>();
        for (Object value : (Object[]) array.getArray()) {
            out.add(((Date) value).toLocalDate());
        }
        return out;
    }
}

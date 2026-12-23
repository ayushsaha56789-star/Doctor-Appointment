package com.mediease.demo;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class SeedShiftTest {

    private static final Instant NOW = Instant.parse("2026-12-23T12:00:00Z");

    @Test
    void datesMoveByWholeDaysAndInstantsStopAtNow() {
        Map<String, Object> history = map("at", "2026-12-21T18:00:00.000Z", "type", "booked");
        Map<String, Object> appointment = map("date", "2026-12-21", "createdAt", "2026-12-20T10:00:00.000Z",
                "history", new ArrayList<>(List.of(history)));
        Map<String, Object> doctor = map("joinedAt", "2025-06-29",
                "blockedDates", new ArrayList<>(List.of("2026-12-30", "2026-12-31")));
        Map<String, Object> patient = map("dob", "1990-05-01", "createdAt", "2025-01-01T00:00:00Z",
                "insurance", map("provider", "Demo", "validTill", "2027-03-31"));
        Map<String, List<Map<String, Object>>> db = new LinkedHashMap<>();
        db.put("appointments", List.of(appointment));
        db.put("doctors", List.of(doctor));
        db.put("patients", List.of(patient));

        SeedShift.apply(db, 2, NOW);

        assertThat(appointment).containsEntry("date", "2026-12-23").containsEntry("createdAt", "2026-12-22T10:00:00Z");
        assertThat(history).containsEntry("at", NOW.toString()).containsEntry("type", "booked");
        assertThat(doctor.get("blockedDates")).isEqualTo(List.of("2027-01-01", "2027-01-02"));
        assertThat(doctor).containsEntry("joinedAt", "2025-07-01");
        assertThat(patient).containsEntry("dob", "1990-05-01");
        assertThat(patient.get("insurance")).isEqualTo(map("provider", "Demo", "validTill", "2027-04-02"));
        assertThat(appointment).doesNotContainKey("followUpDate");
    }

    @Test
    void timestampsAreCappedAtNowEvenWithoutAShift() {
        Map<String, Object> ticket = map("createdAt", "2027-01-01T00:00:00Z", "updatedAt", "2026-12-01T00:00:00Z");
        Map<String, List<Map<String, Object>>> db = new LinkedHashMap<>();
        db.put("tickets", List.of(ticket));

        SeedShift.apply(db, 0, NOW);

        assertThat(ticket).containsEntry("createdAt", NOW.toString()).containsEntry("updatedAt", "2026-12-01T00:00:00Z");
    }

    private static Map<String, Object> map(Object... keysAndValues) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i < keysAndValues.length; i += 2) {
            map.put((String) keysAndValues[i], keysAndValues[i + 1]);
        }
        return map;
    }
}

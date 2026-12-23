package com.mediease.demo;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class SeedShiftTest {

    /** The seed's own anchor: 06:00 in India. */
    private static final Instant ANCHOR = Instant.parse("2026-12-21T00:30:00Z");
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

        SeedShift.apply(db, ANCHOR, 2, NOW);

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

        SeedShift.apply(db, NOW, 0, NOW);

        assertThat(ticket).containsEntry("createdAt", NOW.toString()).containsEntry("updatedAt", "2026-12-01T00:00:00Z");
    }

    @Test
    void aRequestStillWaitingKeepsItsAgeSoTheTimersDoNotExpireItOnLoad() {
        // Made 21.5 hours before the anchor. Loaded 11.5 hours later in the day than the anchor, a
        // whole-day shift would make it 33 hours old.
        Map<String, Object> booked = map("at", "2026-12-20T03:00:00Z", "type", "booked");
        Map<String, Object> request = map("id", "a1", "code", "ME-AAAAA", "status", "pending",
                "createdAt", "2026-12-20T03:00:00Z", "history", new ArrayList<>(List.of(booked)));
        Map<String, Object> visit = map("id", "a2", "code", "ME-BBBBB", "status", "confirmed",
                "createdAt", "2026-12-20T03:00:00Z");
        Map<String, Object> paid = map("appointmentId", "a1", "createdAt", "2026-12-20T03:01:00Z");
        Map<String, Object> otherPayment = map("appointmentId", "a2", "createdAt", "2026-12-20T03:01:00Z");
        Map<String, Object> sent = map("link", "/patient/appointments/a1", "createdAt", "2026-12-20T03:00:00Z");
        Map<String, Object> otherNotice = map("link", "/patient/appointments/a2", "createdAt", "2026-12-20T03:00:00Z");
        Map<String, Object> logged = map("target", "Appointment ME-AAAAA", "at", "2026-12-20T03:00:00Z");
        Map<String, List<Map<String, Object>>> db = new LinkedHashMap<>();
        db.put("appointments", List.of(request, visit));
        db.put("payments", List.of(paid, otherPayment));
        db.put("notifications", List.of(sent, otherNotice));
        db.put("activity", List.of(logged));

        SeedShift.apply(db, ANCHOR, 2, NOW);

        assertThat(request).containsEntry("createdAt", "2026-12-22T14:30:00Z");
        assertThat(booked).containsEntry("at", "2026-12-22T14:30:00Z");
        assertThat(paid).containsEntry("createdAt", "2026-12-22T14:31:00Z");
        assertThat(sent).containsEntry("createdAt", "2026-12-22T14:30:00Z");
        assertThat(logged).containsEntry("at", "2026-12-22T14:30:00Z");
        // Everything else moves by whole days.
        assertThat(visit).containsEntry("createdAt", "2026-12-22T03:00:00Z");
        assertThat(otherPayment).containsEntry("createdAt", "2026-12-22T03:01:00Z");
        assertThat(otherNotice).containsEntry("createdAt", "2026-12-22T03:00:00Z");
    }

    @Test
    void loadedEarlierInTheDayThanTheAnchorARequestIsOnlyYounger() {
        Map<String, Object> request = map("id", "a1", "status", "pending", "createdAt", "2026-12-20T03:00:00Z");
        Map<String, List<Map<String, Object>>> db = new LinkedHashMap<>();
        db.put("appointments", List.of(request));

        SeedShift.apply(db, ANCHOR, 2, Instant.parse("2026-12-22T20:00:00Z"));

        assertThat(request).containsEntry("createdAt", "2026-12-22T03:00:00Z");
    }

    private static Map<String, Object> map(Object... keysAndValues) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i < keysAndValues.length; i += 2) {
            map.put((String) keysAndValues[i], keysAndValues[i + 1]);
        }
        return map;
    }
}

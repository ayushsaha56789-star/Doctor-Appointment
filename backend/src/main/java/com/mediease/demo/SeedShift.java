package com.mediease.demo;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.HashSet;
import java.util.List;
import java.util.ListIterator;
import java.util.Map;
import java.util.Set;
import java.util.function.UnaryOperator;

/**
 * Moves the DEMO DATA's dates so it reads as current: calendar dates move by whole days, and
 * timestamps move by the same number of days but never past now. Requests still waiting for the
 * doctor keep their age instead (see {@link #apply}). Fields are named by path:
 * {@code a.b} is a nested field and {@code a[]} every element of a list.
 * <p>
 * Dates of birth, years in a doctor's education or career and a hospital's founding year are
 * not listed, so they stay as they are.
 */
final class SeedShift {

    /** Calendar dates (YYYY-MM-DD) per collection of the seed. */
    static final Map<String, List<String>> DATES = Map.of(
            "patients", List.of("insurance.validTill"),
            "doctors", List.of("blockedDates[]", "joinedAt"),
            "appointments", List.of("date", "followUpDate"),
            "prescriptions", List.of("date", "followUpDate"),
            "records", List.of("date"),
            "reviews", List.of("date", "doctorReply.date"),
            "reminders", List.of("date"),
            "medicines", List.of("startDate", "endDate", "log[].date"));

    /** Instants (ISO-8601 UTC) per collection of the seed. */
    static final Map<String, List<String>> INSTANTS = Map.ofEntries(
            Map.entry("users", List.of("createdAt", "lastLoginAt")),
            Map.entry("patients", List.of("createdAt")),
            Map.entry("family", List.of("createdAt")),
            Map.entry("appointments", List.of("createdAt", "updatedAt", "history[].at")),
            Map.entry("payments", List.of("createdAt", "refundedAt")),
            Map.entry("consultationNotes", List.of("createdAt")),
            Map.entry("records", List.of("createdAt")),
            Map.entry("notifications", List.of("createdAt")),
            Map.entry("reminders", List.of("createdAt")),
            Map.entry("medicines", List.of("createdAt", "log[].at")),
            Map.entry("activity", List.of("at")),
            Map.entry("tickets", List.of("createdAt", "updatedAt")));

    private SeedShift() {
    }

    /**
     * Shifts the listed fields of {@code db} in place. {@code anchor} is the moment the seed was
     * written for, and {@code days} the calendar days from its date to today's.
     * <p>
     * Requests still waiting for the doctor keep their age instead: each was made as long before
     * {@code now} as it was before the anchor, and its payment and any notice or activity about it
     * move with it. Moved by whole days only, a request could be more than 24 hours old as soon as
     * the demo loads, and the timers would expire it at once.
     */
    static void apply(Map<String, List<Map<String, Object>>> db, Instant anchor, long days, Instant now) {
        UnaryOperator<Object> date = value -> LocalDate.parse((String) value).plusDays(days).toString();
        shift(db, DATES, date);
        shift(db, INSTANTS, later(Duration.ofDays(days), now));
        Duration late = Duration.between(anchor.plus(days, ChronoUnit.DAYS), now);
        if (late.isPositive()) {
            keepRequestsWaiting(db, later(late, now));
        }
    }

    /** Moves an instant on by {@code by}, but never past now. */
    private static UnaryOperator<Object> later(Duration by, Instant now) {
        return value -> {
            Instant moved = Instant.parse((String) value).plus(by);
            return (moved.isAfter(now) ? now : moved).toString();
        };
    }

    private static void keepRequestsWaiting(Map<String, List<Map<String, Object>>> db, UnaryOperator<Object> change) {
        Set<Object> ids = new HashSet<>();
        Set<Object> targets = new HashSet<>();
        for (Map<String, Object> appointment : db.getOrDefault("appointments", List.of())) {
            if ("pending".equals(appointment.get("status"))) {
                ids.add(appointment.get("id"));
                targets.add("Appointment " + appointment.get("code"));
                for (String path : INSTANTS.get("appointments")) {
                    update(appointment, List.of(path.split("\\.")), change);
                }
            }
        }
        for (Map<String, Object> payment : db.getOrDefault("payments", List.of())) {
            if (ids.contains(payment.get("appointmentId"))) {
                update(payment, List.of("createdAt"), change);
            }
        }
        for (Map<String, Object> notification : db.getOrDefault("notifications", List.of())) {
            // Links end with the appointment's id, as in /patient/appointments/a7.
            if (notification.get("link") instanceof String link
                    && ids.contains(link.substring(link.lastIndexOf('/') + 1))) {
                update(notification, List.of("createdAt"), change);
            }
        }
        for (Map<String, Object> entry : db.getOrDefault("activity", List.of())) {
            if (targets.contains(entry.get("target"))) {
                update(entry, List.of("at"), change);
            }
        }
    }

    private static void shift(Map<String, List<Map<String, Object>>> db, Map<String, List<String>> fields,
                              UnaryOperator<Object> change) {
        fields.forEach((collection, paths) -> {
            List<Map<String, Object>> rows = db.get(collection);
            if (rows == null) {
                return;
            }
            for (Map<String, Object> row : rows) {
                for (String path : paths) {
                    update(row, List.of(path.split("\\.")), change);
                }
            }
        });
    }

    @SuppressWarnings("unchecked")
    private static void update(Map<String, Object> node, List<String> path, UnaryOperator<Object> change) {
        String segment = path.getFirst();
        boolean each = segment.endsWith("[]");
        String key = each ? segment.substring(0, segment.length() - 2) : segment;
        Object value = node.get(key);
        if (value == null) {
            return;
        }
        List<String> rest = path.subList(1, path.size());
        if (each) {
            if (!(value instanceof List<?>)) {
                return;
            }
            ListIterator<Object> items = ((List<Object>) value).listIterator();
            while (items.hasNext()) {
                Object item = items.next();
                if (rest.isEmpty()) {
                    if (item != null) {
                        items.set(change.apply(item));
                    }
                } else if (item instanceof Map<?, ?> child) {
                    update((Map<String, Object>) child, rest, change);
                }
            }
        } else if (rest.isEmpty()) {
            node.put(key, change.apply(value));
        } else if (value instanceof Map<?, ?> child) {
            update((Map<String, Object>) child, rest, change);
        }
    }
}

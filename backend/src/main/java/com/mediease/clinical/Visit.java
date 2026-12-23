package com.mediease.clinical;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.Set;

/** A booking as the clinical services read it. */
record Visit(String id, String code, String status, LocalDate date, LocalTime time, String mode, String patientId,
             String memberId, String patientName, String reason, LocalDate followUpDate, String followUpOf,
             String doctorId, String doctorName, String hospitalName, Instant endsAt) {

    /** Visits whose notes and prescription can be written, and that can carry a follow-up (the app's rule). */
    static final Set<String> WRITABLE = Set.of("confirmed", "completed");

    private static final DateTimeFormatter HH_MM = DateTimeFormatter.ofPattern("HH:mm");

    VisitRef ref() {
        return new VisitRef(id, code, status, date, HH_MM.format(time), mode, patientId, memberId, patientName, reason,
                followUpDate, followUpOf);
    }

    boolean writable() {
        return WRITABLE.contains(status);
    }

    /** Requested or confirmed and not over yet, as the app counts an upcoming visit. */
    boolean upcoming(Instant now) {
        return ("pending".equals(status) || "confirmed".equals(status)) && now.isBefore(endsAt);
    }

    /** {@code patientId}, or {@code patientId~memberId} for a family member: one person, as the app keys them. */
    String personKey() {
        return memberId == null ? patientId : patientId + "~" + memberId;
    }

    /** "2026-12-23 09:30", for ordering visits by when they happen. */
    String when() {
        return date + " " + HH_MM.format(time);
    }
}

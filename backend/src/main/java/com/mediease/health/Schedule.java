package com.mediease.health;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** A medicine schedule as stored, without its dose log. */
record Schedule(String id, String patientId, String memberId, String prescriptionId, String medicine, String dosage,
                String timing, List<String> times, List<String> days, LocalDate startDate, LocalDate endDate,
                String instructions, boolean active, Instant createdAt, long version) {

    /** Whether doses are due on {@code date}: within the dates, on one of the days. */
    boolean appliesOn(LocalDate date) {
        return !date.isBefore(startDate) && (endDate == null || !date.isAfter(endDate))
                && (days.isEmpty() || days.contains(HealthTimes.dayKey(date)));
    }

    MedicineView view(List<DoseLogView> log) {
        return new MedicineView(id, patientId, memberId, medicine, dosage, timing, times, days, startDate, endDate,
                instructions, active, prescriptionId, log, createdAt, version);
    }
}

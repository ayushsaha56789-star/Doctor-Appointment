package com.mediease.health;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * A medicine reminder: the prototype's {@code MedicineSchedule}, plus its version.
 *
 * @param log doses marked taken or skipped in the last {@value MedicineService#LOG_DAYS} days, oldest first
 */
public record MedicineView(String id, String patientId, String memberId, String medicine, String dosage, String timing,
                           List<String> times, List<String> days, LocalDate startDate, LocalDate endDate,
                           String instructions, boolean active, String prescriptionId, List<DoseLogView> log,
                           Instant createdAt, long version) {
}

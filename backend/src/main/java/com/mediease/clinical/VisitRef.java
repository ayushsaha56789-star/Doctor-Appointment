package com.mediease.clinical;

import java.time.LocalDate;

/**
 * The parts of a booking the clinical pages show. The date and "HH:mm" time are wall-clock at the
 * hospital.
 *
 * @param followUpDate the follow-up the doctor suggested after this visit, if any
 * @param followUpOf   the earlier visit this booking follows up, if any
 */
public record VisitRef(String id, String code, String status, LocalDate date, String time, String mode,
                       String patientId, String memberId, String patientName, String reason, LocalDate followUpDate,
                       String followUpOf) {
}

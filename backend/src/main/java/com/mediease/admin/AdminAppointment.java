package com.mediease.admin;

import java.time.Instant;
import java.time.LocalDate;

/**
 * An appointment as the admin lists show it, with the doctor's, specialization's and hospital's
 * names. The date and time are wall-clock in the hospital's zone; amounts are whole rupees.
 */
public record AdminAppointment(String id, String code, String patientId, String memberId, String patientName,
                               String doctorId, String doctorName, String specializationId, String hospitalId,
                               String hospitalName, LocalDate date, String time, int durationMin, String mode,
                               String status, String reason, int fee, int platformFee, int discount, String coupon,
                               int total, String paymentStatus, String cancelReason, String cancelledBy,
                               String rejectReason, Instant createdAt) {
}

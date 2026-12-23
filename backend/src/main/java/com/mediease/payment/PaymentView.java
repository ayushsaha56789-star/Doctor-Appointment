package com.mediease.payment;

import java.time.Instant;

/**
 * A payment and its receipt. <strong>Simulated</strong>: no gateway is connected and no money
 * moved; {@code txnRef} starts with {@code SIM-} and {@code simulated} is always true.
 *
 * @param amount       what was charged: fee + platform fee - discount
 * @param refundAmount what was refunded (simulated), when {@code status} is {@code refunded}
 */
public record PaymentView(String id, String appointmentId, String appointmentCode, String patientId,
                          String patientName, String doctorId, String doctorName, int fee, int platformFee,
                          int discount, String coupon, int amount, String method, String methodLabel, String status,
                          String txnRef, Instant createdAt, Integer refundAmount, Instant refundedAt,
                          boolean simulated) {
}

package com.mediease.admin;

import java.time.Instant;

/**
 * A simulated payment as the admin pages list it. No real payment gateway is connected.
 *
 * @param status       success, failed, pending or refunded
 * @param refundAmount for a refunded payment, how much went back
 */
record AdminPayment(String id, String txnRef, String appointmentId, String appointmentCode, String patientId,
                    String patientName, String doctorId, String doctorName, int fee, int platformFee, int discount,
                    String coupon, int amount, String method, String methodLabel, String status, Instant createdAt,
                    Instant refundedAt, Integer refundAmount, boolean simulated) {
}

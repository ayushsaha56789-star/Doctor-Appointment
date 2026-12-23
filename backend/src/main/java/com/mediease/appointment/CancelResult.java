package com.mediease.appointment;

/**
 * The outcome of a cancellation.
 *
 * @param refund the simulated refund in rupees; 0 when nothing is refunded
 */
public record CancelResult(int refund, AppointmentView appointment) {
}

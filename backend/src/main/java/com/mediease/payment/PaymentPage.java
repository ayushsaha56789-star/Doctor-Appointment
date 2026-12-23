package com.mediease.payment;

import java.time.LocalDate;
import java.util.List;

/**
 * One page of the patient's payments. {@code page} counts from 0 and {@code total} counts every
 * match of the filters; {@code summary} and {@code dueAtClinic} cover all of the patient's
 * payments and visits, whatever the filters.
 */
public record PaymentPage(List<PaymentView> items, int page, int size, int total, Summary summary,
                          List<DueAtClinic> dueAtClinic) {

    /**
     * Totals of every payment (all simulated).
     *
     * @param paid     charged by payments that went through, refunded ones included
     * @param refunded refunded so far
     * @param net      paid - refunded
     * @param count    every payment, refunded ones included. A simulated payment that fails
     *                 books nothing and leaves no payment, so it is never counted.
     */
    public record Summary(int paid, int refunded, int net, int count) {
    }

    /** An upcoming visit the patient chose to pay for at the clinic. */
    public record DueAtClinic(String appointmentId, String code, String doctorName, String patientName,
                              LocalDate date, String time, String mode, int total) {
    }
}

package com.mediease.admin;

import java.util.List;
import java.util.Map;

/**
 * One page of the payments list.
 *
 * @param total    payments matching the filters
 * @param totals   sums over every matching payment
 * @param statuses every payment, by status
 */
record AdminPaymentPage(List<AdminPayment> items, int page, int size, int total, Totals totals,
                        Map<String, Integer> statuses) {

    /**
     * @param collected    what was kept: successful payments, and refunded ones less the refund
     * @param refunded     what went back to patients
     * @param platformFees the platform fees of successful payments
     */
    record Totals(long collected, long refunded, long platformFees) {
    }
}

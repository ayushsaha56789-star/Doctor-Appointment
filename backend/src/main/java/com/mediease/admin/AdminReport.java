package com.mediease.admin;

import com.mediease.common.api.L10n;
import java.time.LocalDate;
import java.util.List;

/**
 * Appointments in a date range, grouped by day, doctor or specialization, as the reports page
 * shows them. Revenue is simulated: the totals of paid appointments.
 *
 * @param days         the days in the range
 * @param rows         by day: every day of the range in order, empty ones included; otherwise the
 *                     busiest first
 * @param platformFees the platform fees of paid appointments
 */
record AdminReport(String group, LocalDate from, LocalDate to, int days, List<Row> rows, Row totals,
                   long platformFees) {

    /**
     * @param key       the date, doctor id or specialization id
     * @param cancelled cancelled or declined
     */
    record Row(String key, L10n label, int total, int completed, int cancelled, int noShow, long revenue) {
    }
}

package com.mediease.schedule;

import java.time.LocalDate;

/**
 * Consecutive days off from today on.
 *
 * @param held requested or confirmed bookings on those days; days off do not cancel them
 */
public record LeaveRun(LocalDate from, LocalDate to, int days, int held) {
}

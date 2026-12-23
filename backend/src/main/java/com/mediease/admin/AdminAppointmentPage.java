package com.mediease.admin;

import java.util.List;
import java.util.Map;

/**
 * A page of appointments, latest visit first.
 *
 * @param totalValue the sum of {@code total} over every matching appointment, not just this page
 * @param statuses   how many appointments have each status, whatever the filters
 */
public record AdminAppointmentPage(List<AdminAppointment> items, int page, int size, int total, long totalValue,
                                   Map<String, Integer> statuses) {
}

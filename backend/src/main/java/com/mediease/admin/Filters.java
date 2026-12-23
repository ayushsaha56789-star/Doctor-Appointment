package com.mediease.admin;

import com.mediease.common.error.ApiException;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** Checks for the admin lists' filter values. */
final class Filters {

    /** The longest date range a list or report covers. */
    static final int MAX_RANGE_DAYS = 366;

    private Filters() {
    }

    /** The value, or null when none was given; anything outside {@code allowed} is refused. */
    static String oneOf(String field, String value, List<String> allowed) {
        if (value == null || value.isBlank() || "all".equals(value)) {
            return null;
        }
        if (!allowed.contains(value)) {
            throw ApiException.invalidFields(Map.of(field, "Choose " + String.join(", ", allowed) + "."));
        }
        return value;
    }

    /** The sort, or {@code fallback} when none was given. */
    static String sort(String value, List<String> allowed, String fallback) {
        String sort = oneOf("sort", value, allowed);
        return sort == null ? fallback : sort;
    }

    static String query(String q) {
        return q == null || q.isBlank() ? null : q.trim();
    }

    /** Refuses a range longer than {@link #MAX_RANGE_DAYS} or one that ends before it starts. */
    static void range(LocalDate from, LocalDate to) {
        if (to.isBefore(from)) {
            throw ApiException.invalidFields(Map.of("to", "Choose an end date on or after the start."));
        }
        if (from.plusDays(MAX_RANGE_DAYS - 1L).isBefore(to)) {
            throw ApiException.invalidFields(Map.of("to", "Choose at most " + MAX_RANGE_DAYS + " days."));
        }
    }
}

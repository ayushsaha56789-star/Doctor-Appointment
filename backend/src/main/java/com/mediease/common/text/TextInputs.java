package com.mediease.common.text;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Normalizes what people type, the way the app's forms do, before request bodies are validated:
 * text is trimmed, blank optional text becomes "not given", mobile numbers are written as
 * "+91 XXXXX XXXXX" and lists of labels lose blanks and repeats.
 */
public final class TextInputs {

    /** "+91 XXXXX XXXXX", the format {@link #mobile} produces for a valid Indian mobile number. */
    public static final String MOBILE_PATTERN = "\\+91 \\d{5} \\d{5}";
    public static final String MOBILE_MESSAGE = "Enter a 10-digit mobile number.";

    /** Ten digits, or +91 and ten digits, ignoring spaces and dashes. */
    private static final Pattern INDIAN_MOBILE = Pattern.compile("(?:\\+91)?(\\d{10})");

    private TextInputs() {
    }

    /** Trimmed text, or null when nothing was given. */
    public static String trim(String value) {
        return value == null ? null : value.trim();
    }

    /** Trimmed text, or null when the value is missing or blank (for optional fields). */
    public static String optional(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    /**
     * Optional text cut to at most {@code max} characters, for text written by the server from other
     * data (a prescription, a booking) rather than typed into a form that would be validated.
     */
    public static String clip(String value, int max) {
        String trimmed = optional(value);
        if (trimmed == null || trimmed.codePointCount(0, trimmed.length()) <= max) {
            return trimmed;
        }
        return trimmed.substring(0, trimmed.offsetByCodePoints(0, max)).trim();
    }

    public static String email(String value) {
        return value == null ? null : value.trim().toLowerCase(Locale.ROOT);
    }

    /** "+91 XXXXX XXXXX" (the app's {@code formatMobile}), or the trimmed input if it is not a mobile number. */
    public static String mobile(String value) {
        String trimmed = optional(value);
        if (trimmed == null) {
            return null;
        }
        var match = INDIAN_MOBILE.matcher(trimmed.replaceAll("[\\s-]", ""));
        if (!match.matches()) {
            return trimmed;
        }
        String digits = match.group(1);
        return "+91 " + digits.substring(0, 5) + " " + digits.substring(5);
    }

    /**
     * Labels such as allergies or tags: trimmed, blanks dropped, and repeats (ignoring case) kept
     * once, in the order given. A missing list becomes an empty one.
     */
    public static List<String> labels(List<String> values) {
        if (values == null) {
            return List.of();
        }
        Set<String> seen = new LinkedHashSet<>();
        List<String> out = new ArrayList<>();
        for (String value : values) {
            String trimmed = optional(value);
            if (trimmed != null && seen.add(trimmed.toLowerCase(Locale.ROOT))) {
                out.add(trimmed);
            }
        }
        return List.copyOf(out);
    }
}

package com.mediease.auth;

import java.util.Locale;
import java.util.regex.Pattern;

/** Normalizes what people type, the same way the app's forms do, before it is validated. */
final class Inputs {

    /** Ten digits, or +91 and ten digits, ignoring spaces and dashes. */
    private static final Pattern INDIAN_MOBILE = Pattern.compile("(?:\\+91)?(\\d{10})");

    /** At least 8 characters with a letter and a digit, like the app's {@code strongPassword}. */
    static final String PASSWORD_RULE = "(?=.*[A-Za-z])(?=.*\\d).{8,}";
    static final String PASSWORD_MESSAGE = "Use at least 8 characters with a letter and a number.";
    /** BCrypt reads only the first 72 bytes of a password; longer ones are refused, not cut. */
    static final int PASSWORD_MAX_BYTES = 72;

    private Inputs() {
    }

    static String trim(String value) {
        return value == null ? null : value.trim();
    }

    static String email(String value) {
        return value == null ? null : value.trim().toLowerCase(Locale.ROOT);
    }

    /** "+91 XXXXX XXXXX" (the app's {@code formatMobile}), or the trimmed input if it is not a mobile number. */
    static String mobile(String value) {
        if (value == null) {
            return null;
        }
        var match = INDIAN_MOBILE.matcher(value.replaceAll("[\\s-]", ""));
        if (!match.matches()) {
            return value.trim();
        }
        String digits = match.group(1);
        return "+91 " + digits.substring(0, 5) + " " + digits.substring(5);
    }

    static boolean tooLongForBcrypt(String password) {
        return password != null && password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > PASSWORD_MAX_BYTES;
    }
}

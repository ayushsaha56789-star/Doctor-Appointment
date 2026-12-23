package com.mediease.common.id;

import java.security.SecureRandom;

/**
 * Identifiers for rows created through the API, in the same formats as the prototype
 * ({@code src/app/shared/utils/ids.ts}), so seeded and new rows look alike.
 */
public final class Ids {

    /** No 0/O or 1/I, so codes are easy to read aloud at a clinic desk. */
    static final String CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

    private static final SecureRandom RANDOM = new SecureRandom();

    private Ids() {
    }

    /** A unique id with a prefix, e.g. {@code newId("a")} gives "a-m4x9k2q8f3". */
    public static String newId(String prefix) {
        String random = Long.toString(RANDOM.nextLong() >>> 1, 36);
        String id = Long.toString(System.currentTimeMillis(), 36) + random.substring(0, Math.min(5, random.length()));
        return prefix + "-" + id;
    }

    /** {@code length} characters from {@link #CODE_ALPHABET}. */
    public static String shortCode(int length) {
        StringBuilder code = new StringBuilder(length);
        for (int i = 0; i < length; i++) {
            code.append(CODE_ALPHABET.charAt(RANDOM.nextInt(CODE_ALPHABET.length())));
        }
        return code.toString();
    }

    /** Booking reference shown to patients, e.g. "ME-7K2Q9". */
    public static String appointmentCode() {
        return "ME-" + shortCode(5);
    }

    /** Reference for a simulated payment, e.g. "SIM-4F8K2M9Q3T". */
    public static String simulatedTxnRef() {
        return "SIM-" + shortCode(10);
    }

    /** Support ticket reference, e.g. "TKT-7K2Q9M". */
    public static String ticketReference() {
        return "TKT-" + shortCode(6);
    }
}

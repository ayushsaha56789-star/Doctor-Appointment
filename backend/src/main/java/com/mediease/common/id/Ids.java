package com.mediease.common.id;

import java.security.SecureRandom;

/**
 * Identifiers for rows created through the API, in the same formats as the prototype
 * ({@code src/app/shared/utils/ids.ts}), so seeded and new rows look alike.
 */
public final class Ids {

    /** No 0/O or 1/I, so codes are easy to read aloud at a clinic desk. */
    static final String CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

    private static final String ID_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

    private static final SecureRandom RANDOM = new SecureRandom();

    private Ids() {
    }

    /**
     * A unique id with a prefix, e.g. {@code newId("a")} gives "a-mxzuzliz1cdy3k8": the time in
     * base 36, then eight random characters, each picked evenly, so ids made in the same millisecond
     * still differ (about 2.8 trillion possibilities).
     */
    public static String newId(String prefix) {
        StringBuilder id = new StringBuilder(prefix).append('-').append(Long.toString(System.currentTimeMillis(), 36));
        for (int i = 0; i < 8; i++) {
            id.append(ID_ALPHABET.charAt(RANDOM.nextInt(ID_ALPHABET.length())));
        }
        return id.toString();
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

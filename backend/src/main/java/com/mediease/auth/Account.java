package com.mediease.auth;

import java.time.Instant;

/**
 * A row of {@code users}, with the patient or doctor record it belongs to. Holds the password
 * hash, so it never leaves the auth package: responses use {@link AccountView}.
 */
record Account(String id, Role role, String name, String email, String phone, String passwordHash, String status,
               boolean onboarded, Instant createdAt, Instant lastLoginAt, String patientId, String doctorId) {

    static final String ACTIVE = "active";

    boolean active() {
        return ACTIVE.equals(status);
    }
}

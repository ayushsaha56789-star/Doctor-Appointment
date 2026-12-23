package com.mediease.auth;

import java.time.Instant;

/**
 * A row of {@code users}, with the patient or doctor record it belongs to. Holds the password
 * hash, so it never leaves the auth package: responses use {@link AccountView}.
 *
 * @param tokenVersion goes into every access token; a new password adds one, which ends the
 *                     access tokens issued before it (see {@link AccountStatusCache})
 */
record Account(String id, Role role, String name, String email, String phone, String passwordHash, String status,
               boolean onboarded, Instant createdAt, Instant lastLoginAt, String patientId, String doctorId,
               int tokenVersion) {

    static final String ACTIVE = "active";

    boolean active() {
        return ACTIVE.equals(status);
    }
}

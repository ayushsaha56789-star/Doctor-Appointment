package com.mediease.auth;

import java.time.Instant;

/** The signed-in account as clients see it: the prototype's {@code User}, without the password. */
public record AccountView(String id, String role, String name, String email, String phone, String status,
                          boolean onboarded, Instant createdAt, Instant lastLoginAt, String patientId, String doctorId) {

    static AccountView of(Account account) {
        return new AccountView(account.id(), account.role().value(), account.name(), account.email(), account.phone(),
                account.status(), account.onboarded(), account.createdAt(), account.lastLoginAt(), account.patientId(),
                account.doctorId());
    }
}

package com.mediease.auth;

import java.util.Arrays;
import java.util.Optional;

/** Account roles. The value is what the database and the {@code role} token claim hold. */
public enum Role {
    PATIENT("patient"),
    DOCTOR("doctor"),
    ADMIN("admin");

    private final String value;

    Role(String value) {
        this.value = value;
    }

    public String value() {
        return value;
    }

    public static Optional<Role> fromValue(String value) {
        return Arrays.stream(values()).filter(r -> r.value.equals(value)).findFirst();
    }

    public static boolean isKnown(String value) {
        return fromValue(value).isPresent();
    }
}

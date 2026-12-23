package com.mediease.admin;

import java.time.Instant;

/**
 * An account, as the admin users page lists it. Passwords are never returned.
 *
 * @param patientId set for a patient account
 * @param doctorId  set for a doctor account
 */
public record AdminUser(String id, String role, String name, String email, String phone, String status,
                        boolean onboarded, Instant createdAt, Instant lastLoginAt, String patientId, String doctorId) {
}

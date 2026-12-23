package com.mediease.admin;

import java.time.Instant;
import java.time.LocalDate;

/**
 * A patient, as the admin patients page lists them.
 *
 * @param visits every appointment booked by this patient, for themselves or their family
 */
public record AdminPatient(String id, String userId, String name, String email, String phone, String gender,
                           LocalDate dob, String city, String bloodGroup, String status, Instant createdAt, int visits) {
}

package com.mediease.patient;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** The signed-in patient's profile: the prototype's {@code Patient}, plus its version. */
public record ProfileView(String id, String userId, String name, String gender, LocalDate dob, String phone, String email,
                          String city, String address, String bloodGroup, Double heightCm, Double weightKg,
                          List<String> allergies, List<String> conditions, List<String> currentMedications,
                          EmergencyContact emergencyContact, Insurance insurance, Instant createdAt, String status,
                          long version) {
}

package com.mediease.patient;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** A family member: the prototype's {@code FamilyMember}, plus its version. */
public record FamilyMemberView(String id, String ownerId, String name, String relation, String gender, LocalDate dob,
                               String phone, String bloodGroup, List<String> allergies, List<String> conditions,
                               Instant createdAt, long version) {
}

package com.mediease.clinical;

import java.time.LocalDate;
import java.util.List;

/**
 * A person the doctor has seen or will see: an account holder or one of their family members.
 *
 * @param key       {@code patientId}, or {@code patientId~memberId} for a family member
 * @param relation  how a family member is related to the account holder; absent for the holder
 * @param ownerName the account holder's name, for a family member
 * @param bookings  bookings with this doctor, cancelled and missed ones included
 * @param visits    completed visits with this doctor
 * @param lastVisit the newest completed visit
 * @param nextVisit the soonest requested or confirmed visit that is not over yet
 */
public record PatientSummary(String key, String patientId, String memberId, String name, String gender, LocalDate dob,
                             Integer age, String relation, String ownerName, String bloodGroup, List<String> allergies,
                             List<String> conditions, List<String> medications, String phone, String city, int bookings,
                             int visits, VisitRef lastVisit, VisitRef nextVisit) {
}

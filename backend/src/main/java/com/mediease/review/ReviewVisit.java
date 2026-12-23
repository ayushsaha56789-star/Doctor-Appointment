package com.mediease.review;

import java.time.LocalDate;
import java.time.LocalTime;

/**
 * The visit a review is about.
 *
 * @param patientName who the visit was for: the patient, or a family member
 * @param forMember   whether it was a family member's visit
 */
public record ReviewVisit(String appointmentId, String code, LocalDate date, LocalTime time, String mode,
                          String patientName, boolean forMember) {
}

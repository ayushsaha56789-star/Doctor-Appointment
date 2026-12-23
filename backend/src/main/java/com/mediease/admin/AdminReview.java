package com.mediease.admin;

import java.time.LocalDate;
import java.util.List;

/**
 * A review as the moderation page lists it.
 *
 * @param patientName shortened when the review was written, e.g. "Rohan M."
 * @param status      published, pending, hidden or flagged; only published reviews show on the profile
 * @param verified    written after a completed appointment
 * @param replyText   the doctor's reply, if any
 */
record AdminReview(String id, String doctorId, String doctorName, String patientId, String patientName,
                   String appointmentId, int rating, String title, String comment, List<String> tags, LocalDate date,
                   String status, int helpfulCount, boolean verified, String replyText, LocalDate replyDate) {
}

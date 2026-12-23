package com.mediease.review;

import java.time.LocalDate;
import java.util.List;

/**
 * One of the patient's own reviews.
 *
 * @param status  published; flagged while an admin checks text with contact details or a link; or
 *                pending or hidden, as an admin set it
 * @param visit   the visit it is about; none for a review without one
 * @param version the version an edit is based on
 */
public record PatientReview(String id, ReviewDoctor doctor, int rating, String title, String comment, List<String> tags,
                            LocalDate date, String status, int helpfulCount, boolean verified, ReviewReply doctorReply,
                            ReviewVisit visit, long version) {
}

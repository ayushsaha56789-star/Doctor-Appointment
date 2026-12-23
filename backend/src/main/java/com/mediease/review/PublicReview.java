package com.mediease.review;

import java.time.LocalDate;
import java.util.List;

/**
 * A published review as anyone sees it on a doctor's profile. It never says which patient or visit
 * it came from: only the shortened name the patient wrote it under.
 *
 * @param verified written by a patient after a completed visit
 */
public record PublicReview(String id, String doctorId, String patientName, int rating, String title, String comment,
                           List<String> tags, LocalDate date, int helpfulCount, boolean verified, ReviewReply doctorReply) {

    static PublicReview of(ReviewRow r) {
        return new PublicReview(r.id(), r.doctorId(), r.patientName(), r.rating(), r.title(), r.comment(), r.tags(),
                r.date(), r.helpfulCount(), r.verified(), r.reply());
    }
}

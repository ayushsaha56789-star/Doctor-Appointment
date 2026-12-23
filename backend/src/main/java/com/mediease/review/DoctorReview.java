package com.mediease.review;

import java.time.LocalDate;
import java.util.List;

/**
 * A review on the doctor's reviews page. Hidden reviews are not shown to the doctor.
 *
 * @param status  published, or flagged or pending while an admin checks it
 * @param version for the reply: replying again replaces the reply
 */
public record DoctorReview(String id, String appointmentId, String patientName, int rating, String title, String comment,
                           List<String> tags, LocalDate date, String status, int helpfulCount, boolean verified,
                           ReviewReply doctorReply, long version) {

    static DoctorReview of(ReviewRow r) {
        return new DoctorReview(r.id(), r.appointmentId(), r.patientName(), r.rating(), r.title(), r.comment(), r.tags(),
                r.date(), r.status(), r.helpfulCount(), r.verified(), r.reply(), r.version());
    }
}

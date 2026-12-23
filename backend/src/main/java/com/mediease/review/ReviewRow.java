package com.mediease.review;

import java.time.LocalDate;
import java.util.List;

/** A {@code reviews} row. */
record ReviewRow(String id, String doctorId, String patientId, String patientName, String appointmentId, int rating,
                 String title, String comment, List<String> tags, LocalDate date, String status, int helpfulCount,
                 boolean verified, String replyText, LocalDate replyDate, long version) {

    boolean published() {
        return "published".equals(status);
    }

    ReviewReply reply() {
        return replyText == null ? null : new ReviewReply(replyText, replyDate);
    }
}

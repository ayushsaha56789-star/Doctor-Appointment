package com.mediease.review;

import java.util.List;

/**
 * The patient's reviews page.
 *
 * @param reviews  their reviews, newest first
 * @param awaiting completed visits they can still review, most recent first
 * @param expired  completed visits they did not review in time
 * @param average  the average of their ratings to one decimal, or none without reviews
 */
public record PatientReviewPage(List<PatientReview> reviews, List<AwaitingReview> awaiting, int expired, Double average) {
}

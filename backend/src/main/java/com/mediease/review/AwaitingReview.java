package com.mediease.review;

/**
 * A completed visit the patient can still review.
 *
 * @param daysLeft days left to write the review; 0 means today is the last day
 */
public record AwaitingReview(ReviewVisit visit, ReviewDoctor doctor, int daysLeft) {
}

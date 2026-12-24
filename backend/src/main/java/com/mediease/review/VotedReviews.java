package com.mediease.review;

import java.util.List;

/**
 * Of one doctor's published reviews: those the signed-in account marked as helpful, and those it
 * wrote ({@code ownReviewIds}), on which it can't vote.
 */
public record VotedReviews(List<String> reviewIds, List<String> ownReviewIds) {
}

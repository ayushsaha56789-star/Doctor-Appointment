package com.mediease.review;

import java.util.List;

/** The reviews of one doctor that the signed-in account marked as helpful. */
public record VotedReviews(List<String> reviewIds) {
}

package com.mediease.review;

/** A review's helpful count after a vote; {@code voted} is always true, the vote is kept once per account. */
public record HelpfulVote(String reviewId, int helpfulCount, boolean voted) {
}

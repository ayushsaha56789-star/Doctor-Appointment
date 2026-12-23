package com.mediease.review;

import java.util.List;
import java.util.Map;

/**
 * One page of a doctor's published reviews.
 *
 * @param page         counted from 0
 * @param total        published reviews
 * @param rating       the doctor's rating, as the catalogue shows it
 * @param reviewCount  the number of reviews behind that rating
 * @param distribution published reviews per star, "5" to "1"
 */
public record PublicReviewPage(List<PublicReview> items, int page, int size, int total, double rating, int reviewCount,
                               Map<String, Integer> distribution) {
}

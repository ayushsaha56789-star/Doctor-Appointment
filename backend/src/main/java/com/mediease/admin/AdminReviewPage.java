package com.mediease.admin;

import java.util.List;
import java.util.Map;

/**
 * One page of the reviews list.
 *
 * @param total    reviews matching the filters
 * @param statuses every review, by status
 */
record AdminReviewPage(List<AdminReview> items, int page, int size, int total, Map<String, Integer> statuses) {
}

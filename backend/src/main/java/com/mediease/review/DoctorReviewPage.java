package com.mediease.review;

import java.util.List;
import java.util.Map;

/**
 * One page of the doctor's reviews, newest first, with totals over every review they can see.
 *
 * @param page          counted from 0
 * @param total         reviews matching the filter
 * @param all           every review the doctor can see (all but hidden ones)
 * @param awaitingReply of those, the ones without a reply
 * @param replyRate     the share with a reply, 0 to 100
 * @param rating        the doctor's rating, as the catalogue shows it
 * @param reviewCount   the number of reviews behind that rating
 * @param distribution  reviews per star, "5" to "1"
 */
public record DoctorReviewPage(List<DoctorReview> items, int page, int size, int total, int all, int awaitingReply,
                               int replyRate, double rating, int reviewCount, Map<String, Integer> distribution) {
}

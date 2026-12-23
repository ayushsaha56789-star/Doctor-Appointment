package com.mediease.review;

import com.mediease.activity.ActivityLog;
import com.mediease.activity.ActivityLog.Actor;
import com.mediease.activity.ActivityLog.Level;
import com.mediease.common.error.ApiException;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Review moderation, for the admin pages: publishing, holding, hiding or deleting a review keeps
 * the doctor's rating in step with the published reviews, as the app's {@code setStatus} does.
 */
@Service
public class ReviewModeration {

    /** Every review status: published shows on the profile; the others do not. */
    public static final List<String> STATUSES = List.of("published", "pending", "hidden", "flagged");

    private final ReviewRepository repo;
    private final ActivityLog activity;

    ReviewModeration(ReviewRepository repo, ActivityLog activity) {
        this.repo = repo;
        this.activity = activity;
    }

    /** Sets a review's status; the same status again changes nothing. Logged as {@code review.<status>}. */
    @Transactional
    public void setStatus(Actor actor, String reviewId, String status) {
        if (!STATUSES.contains(status)) {
            throw ApiException.invalidFields(Map.of("status", "Choose published, pending, hidden or flagged."));
        }
        ReviewRow review = repo.lock(reviewId).orElseThrow(ReviewService::reviewNotFound);
        if (review.status().equals(status)) {
            return;
        }
        repo.setStatus(reviewId, status);
        if (review.published()) {
            repo.adjustRating(review.doctorId(), -review.rating(), -1);
        } else if ("published".equals(status)) {
            repo.adjustRating(review.doctorId(), review.rating(), 1);
        }
        activity.record(actor, "review." + status, review.patientName(), null,
                "hidden".equals(status) ? Level.WARNING : Level.INFO);
    }

    /** Deletes a review and its helpful votes. Logged as {@code review.deleted}. */
    @Transactional
    public void delete(Actor actor, String reviewId) {
        ReviewRow review = repo.lock(reviewId).orElseThrow(ReviewService::reviewNotFound);
        repo.delete(reviewId);
        if (review.published()) {
            repo.adjustRating(review.doctorId(), -review.rating(), -1);
        }
        activity.record(actor, "review.deleted", review.patientName(), review.rating() + "★", Level.WARNING);
    }
}

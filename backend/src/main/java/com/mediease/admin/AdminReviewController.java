package com.mediease.admin;

import com.mediease.activity.ActivityLog.Actor;
import com.mediease.common.error.ApiException;
import com.mediease.review.ReviewModeration;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/reviews")
@Tag(name = "Admin reviews", description = "Moderation: only published reviews count towards a doctor's rating.")
class AdminReviewController {

    private final CurrentAdmin current;
    private final ReviewQueries queries;
    private final ReviewModeration moderation;

    AdminReviewController(CurrentAdmin current, ReviewQueries queries, ReviewModeration moderation) {
        this.current = current;
        this.queries = queries;
        this.moderation = moderation;
    }

    @GetMapping
    @Operation(summary = "Reviews, newest first",
            description = "Every word of q must appear in the patient, title, comment or doctor.")
    AdminReviewPage list(@AuthenticationPrincipal Jwt jwt,
                         @RequestParam(required = false) String q,
                         @Parameter(description = "published, pending, hidden or flagged") @RequestParam(required = false) String status,
                         @RequestParam(required = false) String doctor,
                         @Parameter(description = "1 to 5") @RequestParam(required = false) Integer rating,
                         @RequestParam(defaultValue = "0") int page,
                         @Parameter(description = "1 to 100, 12 by default") @RequestParam(required = false) Integer size) {
        current.require(jwt);
        if (rating != null && (rating < 1 || rating > 5)) {
            throw ApiException.invalidFields(Map.of("rating", "Choose a rating from 1 to 5."));
        }
        Where where = ReviewQueries.where(Filters.query(q), Filters.oneOf("status", status, ReviewModeration.STATUSES),
                Filters.query(doctor), rating);
        return queries.page(where, page, Paging.size(size, ReviewQueries.PAGE_SIZE));
    }

    @PatchMapping("/{id}/status")
    @Operation(summary = "Publish, hold, hide or flag a review",
            description = "The doctor's rating and review count follow. The same status again changes nothing.")
    AdminReview setStatus(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                          @Valid @RequestBody StatusRequest request) {
        Actor actor = current.require(jwt);
        moderation.setStatus(actor, id, request.status());
        return queries.get(id);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Delete a review", description = "Its helpful votes go too, and the doctor's rating follows.")
    void delete(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        moderation.delete(current.require(jwt), id);
    }
}

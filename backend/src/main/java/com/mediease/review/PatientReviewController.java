package com.mediease.review;

import com.mediease.patient.CurrentPatient;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The signed-in patient's reviews. Patients only. */
@RestController
@RequestMapping("/api/patient/reviews")
@Tag(name = "Patient reviews", description = "Reviewing completed visits, and editing or deleting those reviews.")
class PatientReviewController {

    private final CurrentPatient current;
    private final ReviewService reviews;

    PatientReviewController(CurrentPatient current, ReviewService reviews) {
        this.current = current;
        this.reviews = reviews;
    }

    @GetMapping
    @Operation(summary = "My reviews, the visits I can still review, and how many I missed")
    PatientReviewPage mine(@AuthenticationPrincipal Jwt jwt) {
        return reviews.mine(current.require(jwt));
    }

    @PostMapping
    @Operation(summary = "Review a completed visit",
            description = "Once per visit, up to 30 days after it. Text with a phone number, an email address or a link"
                    + " is held for an admin to check (status flagged) instead of being published.")
    ResponseEntity<PatientReview> create(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ReviewRequest body) {
        return ResponseEntity.status(HttpStatus.CREATED).body(reviews.create(current.require(jwt), body));
    }

    @PutMapping("/{reviewId}")
    @Operation(summary = "Edit my review", description = "Send the version you read; a newer one fails with 409 conflict.")
    PatientReview edit(@AuthenticationPrincipal Jwt jwt, @PathVariable String reviewId,
                       @Valid @RequestBody ReviewEditRequest body) {
        return reviews.edit(current.require(jwt), reviewId, body);
    }

    @DeleteMapping("/{reviewId}")
    @Operation(summary = "Delete my review")
    ResponseEntity<Void> delete(@AuthenticationPrincipal Jwt jwt, @PathVariable String reviewId) {
        reviews.delete(current.require(jwt), reviewId);
        return ResponseEntity.noContent().build();
    }
}

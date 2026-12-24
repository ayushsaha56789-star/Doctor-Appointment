package com.mediease.review;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Helpful votes on published reviews. Any signed-in account. */
@RestController
@RequestMapping("/api/reviews")
@Tag(name = "Reviews")
class HelpfulVoteController {

    private final ReviewService reviews;

    HelpfulVoteController(ReviewService reviews) {
        this.reviews = reviews;
    }

    @PostMapping("/{reviewId}/helpful")
    @Operation(summary = "Mark a published review as helpful",
            description = "Once per account: voting again changes nothing. Not for the review's author or the doctor it is about.")
    HelpfulVote helpful(@AuthenticationPrincipal Jwt jwt, @PathVariable String reviewId) {
        return reviews.markHelpful(jwt.getSubject(), reviewId);
    }

    @GetMapping("/helpful")
    @Operation(summary = "Which of a doctor's reviews this account marked as helpful, and which it wrote")
    VotedReviews voted(@AuthenticationPrincipal Jwt jwt, @RequestParam String doctorId) {
        return reviews.voted(jwt.getSubject(), doctorId);
    }
}

package com.mediease.review;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** A doctor's published reviews, for the public profile. No sign-in needed. */
@RestController
@Tag(name = "Reviews", description = "Doctor reviews: the public list and helpful votes.")
class PublicReviewController {

    private final ReviewService reviews;

    PublicReviewController(ReviewService reviews) {
        this.reviews = reviews;
    }

    @GetMapping("/api/doctors/{doctorId}/reviews")
    @Operation(summary = "An active doctor's published reviews",
            description = "Shown under the patient's shortened name; never says which patient or visit. Pages count from 0.")
    PublicReviewPage list(@PathVariable String doctorId,
                          @Parameter(description = "newest (default), highest or lowest") @RequestParam(required = false) String sort,
                          @Parameter(description = "0 to 1000") @RequestParam(defaultValue = "0") @Max(1000) int page,
                          @Parameter(description = "1 to 50, 5 by default") @RequestParam(required = false) Integer size) {
        return reviews.published(doctorId, sort, page, size);
    }
}

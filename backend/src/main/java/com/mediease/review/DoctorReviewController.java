package com.mediease.review;

import com.mediease.doctor.CurrentDoctor;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The signed-in doctor's reviews and replies. Doctors only. */
@RestController
@RequestMapping("/api/doctor/reviews")
@Tag(name = "Doctor reviews", description = "A doctor's reviews and their public replies.")
class DoctorReviewController {

    private final CurrentDoctor current;
    private final ReviewService reviews;

    DoctorReviewController(CurrentDoctor current, ReviewService reviews) {
        this.current = current;
        this.reviews = reviews;
    }

    @GetMapping
    @Operation(summary = "My reviews, newest first, with the reply rate and stars",
            description = "Every review except those an admin hid. Pages count from 0.")
    DoctorReviewPage list(@AuthenticationPrincipal Jwt jwt,
                          @Parameter(description = "all (default), reply (no reply yet) or a star value from 1 to 5")
                          @RequestParam(required = false) String filter,
                          @Parameter(description = "0 to 1000") @RequestParam(defaultValue = "0") @Max(1000) int page,
                          @Parameter(description = "1 to 50, 8 by default") @RequestParam(required = false) Integer size) {
        return reviews.forDoctor(current.require(jwt), filter, page, size);
    }

    @PutMapping("/{reviewId}/reply")
    @Operation(summary = "Reply to a review", description = "Replying again replaces the reply. The patient is told about the first one.")
    DoctorReview reply(@AuthenticationPrincipal Jwt jwt, @PathVariable String reviewId,
                       @Valid @RequestBody ReplyRequest body) {
        return reviews.reply(current.require(jwt), reviewId, body);
    }
}

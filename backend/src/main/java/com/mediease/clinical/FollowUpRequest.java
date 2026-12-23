package com.mediease.clinical;

import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;

/** A suggested follow-up date, 1 to 365 days from today (India time). */
public record FollowUpRequest(
        @NotNull(message = "Choose the follow-up date.")
        LocalDate date) {
}

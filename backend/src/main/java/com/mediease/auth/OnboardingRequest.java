package com.mediease.auth;

import jakarta.validation.constraints.NotNull;

/** Marks the welcome tour as finished ({@code true}) or to be shown again ({@code false}). */
public record OnboardingRequest(@NotNull(message = "Say whether the tour is done.") Boolean done) {
}

package com.mediease.health;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

/** Marks a dose. Marking it again replaces the earlier mark. */
public record DoseRequest(
        @NotBlank(message = "Choose taken or skipped.")
        @Pattern(regexp = "taken|skipped", message = "Choose taken or skipped.")
        String status) {
}

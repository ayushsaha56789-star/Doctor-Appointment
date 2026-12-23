package com.mediease.health;

import jakarta.validation.constraints.NotBlank;

/** A prescription of the signed-in patient (or a family member) to turn into medicine reminders. */
public record FromPrescriptionRequest(@NotBlank(message = "Choose a prescription.") String prescriptionId) {
}

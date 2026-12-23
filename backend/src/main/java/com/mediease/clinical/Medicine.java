package com.mediease.clinical;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.mediease.common.text.TextInputs;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * One medicine on a prescription, exactly as the doctor writes it. The app never suggests or
 * changes medicines.
 *
 * @param frequency the morning-afternoon-night pattern, such as "1-0-1"
 * @param timing    before-food, after-food (when none is given), with-food, bedtime or any
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record Medicine(
        @NotBlank(message = "Enter the medicine name.")
        @Size(max = 120, message = "Use at most 120 characters for the medicine.")
        String name,

        @NotBlank(message = "Enter the dosage, for example 1 tablet.")
        @Size(max = 60, message = "Use at most 60 characters for the dosage.")
        String dosage,

        @NotBlank(message = "Enter how often, for example 1-0-1.")
        @Size(max = 40, message = "Use at most 40 characters for how often.")
        String frequency,

        @Pattern(regexp = "before-food|after-food|with-food|bedtime|any", message = "Choose a timing from the list.")
        String timing,

        @NotNull(message = "Enter the number of days.")
        @Min(value = 1, message = "Enter between 1 and 365 days.")
        @Max(value = 365, message = "Enter between 1 and 365 days.")
        Integer durationDays,

        @Size(max = 200, message = "Use at most 200 characters for instructions.")
        String instructions) {

    public Medicine {
        name = TextInputs.trim(name);
        dosage = TextInputs.trim(dosage);
        frequency = TextInputs.trim(frequency);
        timing = TextInputs.optional(timing) == null ? "after-food" : timing.trim();
        instructions = TextInputs.optional(instructions);
    }

    /** A row the doctor left empty, which the form drops. */
    boolean blank() {
        return TextInputs.optional(name) == null && TextInputs.optional(dosage) == null
                && TextInputs.optional(frequency) == null && durationDays == null && instructions == null;
    }
}

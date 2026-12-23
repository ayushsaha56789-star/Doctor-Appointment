package com.mediease.clinical;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.mediease.common.text.TextInputs;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;

/**
 * Vitals taken in a visit, each optional, with the app's limits.
 *
 * @param bp    blood pressure such as "120/80"
 * @param tempF temperature in °F
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record Vitals(
        @Pattern(regexp = "\\d{2,3}/\\d{2,3}", message = "Enter BP like 120/80.")
        String bp,

        @Min(value = 30, message = "Enter a pulse between 30 and 220.")
        @Max(value = 220, message = "Enter a pulse between 30 and 220.")
        Integer pulse,

        @DecimalMin(value = "90", message = "Enter a temperature between 90 and 110 °F.")
        @DecimalMax(value = "110", message = "Enter a temperature between 90 and 110 °F.")
        Double tempF,

        @Min(value = 50, message = "Enter an SpO2 between 50 and 100.")
        @Max(value = 100, message = "Enter an SpO2 between 50 and 100.")
        Integer spo2,

        @DecimalMin(value = "1", message = "Enter a weight between 1 and 300 kg.")
        @DecimalMax(value = "300", message = "Enter a weight between 1 and 300 kg.")
        Double weightKg) {

    public Vitals {
        bp = TextInputs.optional(bp);
    }

    /** Whether nothing was recorded, so the note keeps no vitals at all. */
    boolean empty() {
        return bp == null && pulse == null && tempF == null && spo2 == null && weightKg == null;
    }
}

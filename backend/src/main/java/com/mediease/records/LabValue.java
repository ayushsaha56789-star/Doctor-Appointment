package com.mediease.records;

import com.mediease.common.text.TextInputs;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** One line of a lab report, as printed on it. */
public record LabValue(
        @NotBlank(message = "Enter the test name.")
        @Size(max = 60, message = "Use at most 60 characters.")
        String label,

        @NotBlank(message = "Enter the result.")
        @Size(max = 30, message = "Use at most 30 characters.")
        String value,

        @Size(max = 20, message = "Use at most 20 characters.")
        String unit,

        @Size(max = 40, message = "Use at most 40 characters.")
        String range,

        @Pattern(regexp = "low|normal|high", message = "Choose low, normal or high.")
        String flag) {

    public LabValue {
        label = TextInputs.trim(label);
        value = TextInputs.trim(value);
        unit = TextInputs.optional(unit);
        range = TextInputs.optional(range);
        flag = TextInputs.optional(flag);
    }
}

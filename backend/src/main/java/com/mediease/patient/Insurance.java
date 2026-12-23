package com.mediease.patient;

import com.mediease.common.text.TextInputs;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;

/** Health insurance details as the patient typed them. Nothing is checked with an insurer. */
public record Insurance(
        @NotBlank(message = "Enter the insurance provider.")
        @Size(max = 60, message = "Use at most 60 characters.")
        String provider,

        @NotBlank(message = "Enter the policy number.")
        @Size(max = 40, message = "Use at most 40 characters.")
        String policyNo,

        LocalDate validTill) {

    public Insurance {
        provider = TextInputs.optional(provider);
        policyNo = TextInputs.optional(policyNo);
    }

    static Insurance orNull(Insurance insurance) {
        return insurance == null || (insurance.provider == null && insurance.policyNo == null && insurance.validTill == null)
                ? null : insurance;
    }
}

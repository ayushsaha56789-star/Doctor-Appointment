package com.mediease.appointment;

import com.mediease.common.text.TextInputs;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Why an appointment is cancelled or a request declined; the other side sees it. */
public record ReasonRequest(
        @NotBlank(message = "Give a reason.")
        @Size(max = 300, message = "Use at most 300 characters.")
        String reason) {

    public ReasonRequest {
        reason = TextInputs.trim(reason);
    }
}

package com.mediease.admin;

import com.mediease.common.text.TextInputs;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * An admin's change to an appointment's status.
 *
 * @param status confirmed, completed, cancelled, rejected or no-show
 * @param reason for cancelled or rejected, which the patient sees; "Booking policy issue" when left out
 */
record AppointmentStatusRequest(
        @NotBlank(message = "Choose a status.")
        String status,

        @Size(max = 300, message = "Use at most 300 characters.")
        String reason) {

    AppointmentStatusRequest {
        status = TextInputs.trim(status);
        reason = TextInputs.optional(reason);
    }
}

package com.mediease.patient;

import com.mediease.common.text.TextInputs;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Who to call in an emergency. Sent with all three fields, or left out. */
public record EmergencyContact(
        @NotBlank(message = "Enter the contact’s name.")
        @Size(max = 60, message = "Use at most 60 characters.")
        String name,

        @NotBlank(message = "Enter how they are related to you.")
        @Size(max = 30, message = "Use at most 30 characters.")
        String relation,

        @NotBlank(message = "Enter the contact’s mobile number.")
        @Pattern(regexp = TextInputs.MOBILE_PATTERN, message = TextInputs.MOBILE_MESSAGE)
        String phone) {

    public EmergencyContact {
        name = TextInputs.optional(name);
        relation = TextInputs.optional(relation);
        phone = TextInputs.mobile(phone);
    }

    static EmergencyContact orNull(EmergencyContact contact) {
        return contact == null || (contact.name == null && contact.relation == null && contact.phone == null) ? null : contact;
    }
}

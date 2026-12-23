package com.mediease.clinical;

import com.mediease.common.text.TextInputs;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * The doctor's notes for a visit, as the consultation page saves them. Every field is replaced.
 *
 * @param privateNote seen by the doctor only, never by the patient
 * @param version     the version the edit is based on; when given, a newer one fails with 409 conflict
 */
public record NoteRequest(
        @NotBlank(message = "Enter the chief complaint.")
        @Size(max = 300, message = "Use at most 300 characters for the chief complaint.")
        String chiefComplaint,

        @Size(max = 1000, message = "Use at most 1000 characters for observations.")
        String observations,

        @Valid
        Vitals vitals,

        @NotBlank(message = "Enter the plan.")
        @Size(max = 1000, message = "Use at most 1000 characters for the plan.")
        String plan,

        @Size(max = 500, message = "Use at most 500 characters for the private note.")
        String privateNote,

        Long version) {

    public NoteRequest {
        chiefComplaint = TextInputs.trim(chiefComplaint);
        observations = TextInputs.optional(observations);
        vitals = vitals == null || vitals.empty() ? null : vitals;
        plan = TextInputs.trim(plan);
        privateNote = TextInputs.optional(privateNote);
    }
}

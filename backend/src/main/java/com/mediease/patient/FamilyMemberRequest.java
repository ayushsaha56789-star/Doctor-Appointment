package com.mediease.patient;

import com.mediease.common.text.TextInputs;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;

/**
 * A family member, as the family page adds or edits one. Every field is replaced on edit.
 *
 * @param version the version the edit is based on; when given, a newer one fails with 409 conflict
 */
public record FamilyMemberRequest(
        @NotBlank(message = "Enter their full name.")
        @Size(min = 2, max = 60, message = "Use 2 to 60 characters for the name.")
        String name,

        @NotBlank(message = "Choose how they are related to you.")
        @Pattern(regexp = Fields.RELATION, message = Fields.RELATION_MESSAGE)
        String relation,

        @NotBlank(message = "Choose their gender.")
        @Pattern(regexp = Fields.GENDER, message = Fields.GENDER_MESSAGE)
        String gender,

        @NotNull(message = "Enter their date of birth.")
        LocalDate dob,

        @Pattern(regexp = TextInputs.MOBILE_PATTERN, message = TextInputs.MOBILE_MESSAGE)
        String phone,

        @Pattern(regexp = Fields.BLOOD_GROUP, message = Fields.BLOOD_GROUP_MESSAGE)
        String bloodGroup,

        @Size(max = Fields.MAX_LABELS, message = "List at most 20 allergies.")
        List<@Size(max = Fields.LABEL_LENGTH, message = "Use at most 60 characters.") String> allergies,

        @Size(max = Fields.MAX_LABELS, message = "List at most 20 conditions.")
        List<@Size(max = Fields.LABEL_LENGTH, message = "Use at most 60 characters.") String> conditions,

        Long version) {

    public FamilyMemberRequest {
        name = TextInputs.trim(name);
        relation = TextInputs.trim(relation);
        gender = TextInputs.trim(gender);
        phone = TextInputs.mobile(phone);
        bloodGroup = TextInputs.optional(bloodGroup);
        allergies = TextInputs.labels(allergies);
        conditions = TextInputs.labels(conditions);
    }
}

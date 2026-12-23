package com.mediease.patient;

import com.mediease.common.text.TextInputs;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;

/**
 * The whole profile, as the profile page edits it. Every field is replaced: send the current
 * values of the ones that did not change. Text is trimmed, the email lower-cased, the mobile
 * number written as "+91 XXXXX XXXXX" and lists cleaned of blanks and repeats before validation.
 * An emergency contact or insurance with every field blank counts as none.
 *
 * @param version the profile version the edit is based on; when given, a newer profile fails with 409 conflict
 */
public record ProfileRequest(
        @NotBlank(message = "Enter your full name.")
        @Size(min = 2, max = 60, message = "Use 2 to 60 characters for your name.")
        String name,

        @NotBlank(message = "Enter your email address.")
        @Email(message = "Enter a valid email address.")
        @Size(max = 80, message = "This email address is too long.")
        String email,

        @NotBlank(message = "Enter your mobile number.")
        @Pattern(regexp = TextInputs.MOBILE_PATTERN, message = TextInputs.MOBILE_MESSAGE)
        String phone,

        @NotBlank(message = "Choose your gender.")
        @Pattern(regexp = Fields.GENDER, message = Fields.GENDER_MESSAGE)
        String gender,

        @NotNull(message = "Enter your date of birth.")
        LocalDate dob,

        @NotBlank(message = "Enter your city.")
        @Size(min = 2, max = 40, message = "Use 2 to 40 characters for your city.")
        String city,

        @Size(max = 200, message = "Use at most 200 characters for your address.")
        String address,

        @Pattern(regexp = Fields.BLOOD_GROUP, message = Fields.BLOOD_GROUP_MESSAGE)
        String bloodGroup,

        @DecimalMin(value = "50", message = "Enter a height between 50 and 250 cm.")
        @DecimalMax(value = "250", message = "Enter a height between 50 and 250 cm.")
        Double heightCm,

        @DecimalMin(value = "2", message = "Enter a weight between 2 and 300 kg.")
        @DecimalMax(value = "300", message = "Enter a weight between 2 and 300 kg.")
        Double weightKg,

        @Size(max = Fields.MAX_LABELS, message = "List at most 20 allergies.")
        List<@Size(max = Fields.LABEL_LENGTH, message = "Use at most 60 characters.") String> allergies,

        @Size(max = Fields.MAX_LABELS, message = "List at most 20 conditions.")
        List<@Size(max = Fields.LABEL_LENGTH, message = "Use at most 60 characters.") String> conditions,

        @Size(max = Fields.MAX_LABELS, message = "List at most 20 medicines.")
        List<@Size(max = 80, message = "Use at most 80 characters.") String> currentMedications,

        @Valid EmergencyContact emergencyContact,

        @Valid Insurance insurance,

        Long version) {

    public ProfileRequest {
        name = TextInputs.trim(name);
        email = TextInputs.email(email);
        phone = TextInputs.mobile(phone);
        gender = TextInputs.trim(gender);
        city = TextInputs.trim(city);
        address = TextInputs.optional(address);
        bloodGroup = TextInputs.optional(bloodGroup);
        allergies = TextInputs.labels(allergies);
        conditions = TextInputs.labels(conditions);
        currentMedications = TextInputs.labels(currentMedications);
        emergencyContact = EmergencyContact.orNull(emergencyContact);
        insurance = Insurance.orNull(insurance);
    }
}

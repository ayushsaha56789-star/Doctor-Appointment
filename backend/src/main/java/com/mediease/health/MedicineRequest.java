package com.mediease.health;

import com.mediease.common.text.TextInputs;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;

/**
 * A medicine reminder, as the medicines page adds or edits one: the medicine exactly as the
 * doctor wrote it. The app never suggests or changes medicines. Every field is replaced on edit.
 *
 * @param times    "HH:mm" dose times; repeats are dropped and the rest sorted
 * @param days     day keys (sun..sat); none, or all seven, means every day
 * @param active   false pauses the reminder; none means active
 * @param memberId the family member it is for; none means the patient themselves
 * @param version  the version the edit is based on; when given, a newer one fails with 409 conflict
 */
public record MedicineRequest(
        @NotBlank(message = "Enter the medicine name as written on the prescription.")
        @Size(max = 80, message = "Use at most 80 characters for the medicine.")
        String medicine,

        @NotBlank(message = "Enter the dosage, for example 1 tablet.")
        @Size(max = 40, message = "Use at most 40 characters for the dosage.")
        String dosage,

        @NotBlank(message = "Choose when to take it.")
        @Pattern(regexp = "before-food|after-food|with-food|bedtime|any", message = "Choose a timing from the list.")
        String timing,

        @NotEmpty(message = "Add at least one time.")
        @Size(max = 6, message = "Add at most 6 times a day.")
        List<@NotNull @Pattern(regexp = HealthTimes.TIME_PATTERN, message = HealthTimes.TIME_MESSAGE) String> times,

        List<@NotNull @Pattern(regexp = HealthTimes.DAY_PATTERN, message = HealthTimes.DAY_MESSAGE) String> days,

        @NotNull(message = "Choose the start date.")
        LocalDate startDate,

        LocalDate endDate,

        @Size(max = 200, message = "Use at most 200 characters for instructions.")
        String instructions,

        Boolean active,

        String memberId,

        Long version) {

    public MedicineRequest {
        medicine = TextInputs.trim(medicine);
        dosage = TextInputs.trim(dosage);
        timing = TextInputs.trim(timing);
        times = HealthTimes.times(times);
        days = HealthTimes.days(days);
        instructions = TextInputs.optional(instructions);
        active = active == null || active;
        memberId = TextInputs.optional(memberId);
    }
}

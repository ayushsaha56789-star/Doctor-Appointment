package com.mediease.health;

import com.mediease.common.text.TextInputs;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;

/**
 * A health reminder, as the reminders page adds or edits one. Every field is replaced on edit;
 * whether it is done changes only through complete and reopen.
 *
 * @param time     "HH:mm", or none for an all-day reminder
 * @param memberId the family member it is for; none means the patient themselves
 * @param version  the version the edit is based on; when given, a newer one fails with 409 conflict
 */
public record ReminderRequest(
        @NotBlank(message = "Choose the reminder type.")
        @Pattern(regexp = "checkup|test|vaccination|follow-up|appointment|custom", message = "Choose a reminder type from the list.")
        String type,

        @NotBlank(message = "Give the reminder a title.")
        @Size(max = 100, message = "Use at most 100 characters for the title.")
        String title,

        @NotNull(message = "Choose a date.")
        LocalDate date,

        @Pattern(regexp = HealthTimes.TIME_PATTERN, message = HealthTimes.TIME_MESSAGE)
        String time,

        @Size(max = 300, message = "Use at most 300 characters for notes.")
        String notes,

        @Pattern(regexp = "none|weekly|monthly|yearly", message = "Choose none, weekly, monthly or yearly.")
        String repeat,

        String memberId,

        Long version) {

    public ReminderRequest {
        type = TextInputs.trim(type);
        title = TextInputs.trim(title);
        time = TextInputs.optional(time);
        notes = TextInputs.optional(notes);
        repeat = TextInputs.optional(repeat) == null ? "none" : repeat.trim();
        memberId = TextInputs.optional(memberId);
    }
}

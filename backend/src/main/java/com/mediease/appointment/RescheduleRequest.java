package com.mediease.appointment;

import com.mediease.common.text.TextInputs;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.time.LocalDate;

/** A new date and time ({@code HH:mm}, the hospital's zone) for an appointment. */
public record RescheduleRequest(
        @NotNull(message = "Pick a date.")
        LocalDate date,

        @NotBlank(message = "Pick a time.")
        @Pattern(regexp = Fields.TIME, message = Fields.TIME_MESSAGE)
        String time) {

    public RescheduleRequest {
        time = TextInputs.trim(time);
    }
}

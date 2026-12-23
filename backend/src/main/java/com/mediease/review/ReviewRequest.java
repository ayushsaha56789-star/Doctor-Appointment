package com.mediease.review;

import com.mediease.common.text.TextInputs;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * A new review of a completed visit, as the review form sends it.
 *
 * @param tags from the form's list; repeats are kept once
 */
public record ReviewRequest(
        @NotBlank(message = "Choose the visit to review.")
        String appointmentId,

        @NotNull(message = "Choose a rating.")
        @Min(value = 1, message = "Choose 1 to 5 stars.")
        @Max(value = 5, message = "Choose 1 to 5 stars.")
        Integer rating,

        @Size(max = 80, message = "Use at most 80 characters for the title.")
        String title,

        @NotBlank(message = "Tell others about the visit.")
        @Size(min = 20, max = 1000, message = "Write 20 to 1000 characters.")
        String comment,

        List<String> tags) {

    public ReviewRequest {
        appointmentId = TextInputs.trim(appointmentId);
        title = TextInputs.optional(title);
        comment = TextInputs.trim(comment);
        tags = TextInputs.labels(tags);
    }
}

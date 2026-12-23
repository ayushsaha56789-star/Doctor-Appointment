package com.mediease.review;

import com.mediease.common.text.TextInputs;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * An edit of the patient's own review. Every field is replaced.
 *
 * @param version the version the edit is based on; when given, a newer one fails with 409 conflict
 */
public record ReviewEditRequest(
        @NotNull(message = "Choose a rating.")
        @Min(value = 1, message = "Choose 1 to 5 stars.")
        @Max(value = 5, message = "Choose 1 to 5 stars.")
        Integer rating,

        @Size(max = 80, message = "Use at most 80 characters for the title.")
        String title,

        @NotBlank(message = "Tell others about the visit.")
        @Size(min = 20, max = 1000, message = "Write 20 to 1000 characters.")
        String comment,

        List<String> tags,

        Long version) {

    public ReviewEditRequest {
        title = TextInputs.optional(title);
        comment = TextInputs.trim(comment);
        tags = TextInputs.labels(tags);
    }
}

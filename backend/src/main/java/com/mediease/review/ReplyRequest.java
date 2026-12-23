package com.mediease.review;

import com.mediease.common.text.TextInputs;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** The doctor's public reply to a review; replying again replaces it. */
public record ReplyRequest(
        @NotBlank(message = "Write a reply.")
        @Size(min = 5, max = 600, message = "Write 5 to 600 characters.")
        String text) {

    public ReplyRequest {
        text = TextInputs.trim(text);
    }
}

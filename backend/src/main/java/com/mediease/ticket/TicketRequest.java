package com.mediease.ticket;

import com.mediease.common.text.TextInputs;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** A message to support, with the fields and limits of the help page's contact form. */
public record TicketRequest(
        @NotBlank(message = "Enter your name.")
        @Size(max = 80, message = "Use at most 80 characters for your name.")
        String name,

        @NotBlank(message = "Enter your email address.")
        @Email(message = "Enter a valid email address.")
        @Size(max = 120, message = "Use at most 120 characters for your email address.")
        String email,

        @NotBlank(message = "Choose a topic.")
        @Pattern(regexp = "booking|payment|account|technical|feedback|other", message = "Choose a topic from the list.")
        String category,

        @NotBlank(message = "Enter a subject.")
        @Size(min = 4, max = 120, message = "Use 4 to 120 characters for the subject.")
        String subject,

        @NotBlank(message = "Tell us how we can help.")
        @Size(min = 15, max = 1000, message = "Write 15 to 1000 characters.")
        String message) {

    public TicketRequest {
        name = TextInputs.trim(name);
        email = TextInputs.email(email);
        category = TextInputs.trim(category);
        subject = TextInputs.trim(subject);
        message = TextInputs.trim(message);
    }
}

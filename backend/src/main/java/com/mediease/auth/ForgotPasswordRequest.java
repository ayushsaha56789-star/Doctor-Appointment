package com.mediease.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Ask for a reset link for the account with this email. */
public record ForgotPasswordRequest(
        @NotBlank(message = "Enter your email address.")
        @Email(message = "Enter a valid email address.")
        @Size(max = 254, message = "This email address is too long.")
        String email) {

    public ForgotPasswordRequest {
        email = Inputs.email(email);
    }
}

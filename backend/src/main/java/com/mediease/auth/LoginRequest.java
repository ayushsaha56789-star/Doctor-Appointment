package com.mediease.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Sign-in with email and password.
 *
 * @param remember keep the account signed in after the browser closes (default: no)
 */
public record LoginRequest(
        @NotBlank(message = "Enter your email address.")
        @Email(message = "Enter a valid email address.")
        @Size(max = 254, message = "This email address is too long.")
        String email,

        @NotNull(message = "Enter your password.")
        @Size(min = 1, max = 200, message = "Enter your password.")
        String password,

        Boolean remember) {

    public LoginRequest {
        email = Inputs.email(email);
    }

    boolean rememberOrDefault() {
        return remember != null && remember;
    }
}

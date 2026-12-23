package com.mediease.auth;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Change the signed-in account's password. The new one follows the registration rule. */
public record ChangePasswordRequest(
        @NotNull(message = "Enter your current password.")
        @Size(min = 1, max = 200, message = "Enter your current password.")
        String currentPassword,

        @NotNull(message = "Choose a new password.")
        @Pattern(regexp = Inputs.PASSWORD_RULE, flags = Pattern.Flag.DOTALL, message = Inputs.PASSWORD_MESSAGE)
        String newPassword) {
}

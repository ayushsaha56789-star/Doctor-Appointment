package com.mediease.auth;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Choose a new password with a reset link.
 *
 * @param token the {@code token} from the link's {@code #token=} part
 */
public record ResetPasswordRequest(
        @NotBlank(message = "This reset link is incomplete. Open the link from the email again.")
        @Size(max = 100, message = "This reset link is incomplete. Open the link from the email again.")
        String token,

        @NotNull(message = "Choose a new password.")
        @Pattern(regexp = Inputs.PASSWORD_RULE, flags = Pattern.Flag.DOTALL, message = Inputs.PASSWORD_MESSAGE)
        String newPassword) {
}

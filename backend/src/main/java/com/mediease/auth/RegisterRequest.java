package com.mediease.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;

/**
 * A new patient account, with the fields and rules of the app's registration form. Doctors and
 * admins cannot register themselves. Text is trimmed, the email lower-cased and the mobile number
 * written as "+91 XXXXX XXXXX" before validation.
 *
 * @param remember keep the account signed in after the browser closes (default: yes, as in the app)
 */
public record RegisterRequest(
        @NotBlank(message = "Enter your full name.")
        @Size(min = 3, max = 60, message = "Use 3 to 60 characters for your name.")
        String name,

        @NotBlank(message = "Enter your email address.")
        @Email(message = "Enter a valid email address.")
        @Size(max = 254, message = "This email address is too long.")
        String email,

        @NotBlank(message = "Enter your mobile number.")
        @Pattern(regexp = "\\+91 \\d{5} \\d{5}", message = "Enter a 10-digit mobile number.")
        String phone,

        @NotBlank(message = "Choose your gender.")
        @Pattern(regexp = "female|male|other", message = "Choose female, male or other.")
        String gender,

        @NotNull(message = "Enter your date of birth.")
        LocalDate dob,

        @NotBlank(message = "Enter your city.")
        @Size(min = 2, max = 40, message = "Use 2 to 40 characters for your city.")
        String city,

        @NotNull(message = "Choose a password.")
        @Pattern(regexp = Inputs.PASSWORD_RULE, flags = Pattern.Flag.DOTALL, message = Inputs.PASSWORD_MESSAGE)
        String password,

        Boolean remember) {

    public RegisterRequest {
        name = Inputs.trim(name);
        email = Inputs.email(email);
        phone = Inputs.mobile(phone);
        gender = Inputs.trim(gender);
        city = Inputs.trim(city);
    }

    boolean rememberOrDefault() {
        return remember == null || remember;
    }
}

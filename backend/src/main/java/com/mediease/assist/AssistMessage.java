package com.mediease.assist;

import com.mediease.common.text.TextInputs;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * A message to MediAssist, with the chat box's limit.
 *
 * @param lang the app's language, en (the default) or hi; a message written in Devanagari is
 *             answered in Hindi either way
 */
public record AssistMessage(
        @NotBlank(message = "Type a message.")
        @Size(max = AssistMessage.MAX_LENGTH, message = "Use at most 500 characters.")
        String message,

        @Pattern(regexp = "en|hi", message = "Choose en or hi.")
        String lang) {

    /** The app's MESSAGE_MAX. */
    public static final int MAX_LENGTH = 500;

    public AssistMessage {
        message = TextInputs.trim(message);
        lang = TextInputs.optional(lang);
    }

    String langOrDefault() {
        return lang == null ? "en" : lang;
    }
}

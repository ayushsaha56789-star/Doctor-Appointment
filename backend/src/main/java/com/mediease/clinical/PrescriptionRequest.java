package com.mediease.clinical;

import com.mediease.common.text.TextInputs;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.regex.Pattern;

/**
 * A prescription as the consultation page saves it. Every field is replaced. Empty medicine rows
 * are dropped, and advice and tests are kept one line each, without bullets or blank lines.
 * It needs at least one medicine or one line of advice.
 *
 * @param advice       lines of advice; a line with line breaks becomes several
 * @param followUpDate a suggested follow-up, 1 to 365 days ahead (an unchanged date is kept as it is)
 * @param version      the version the edit is based on; when given, a newer one fails with 409 conflict
 */
public record PrescriptionRequest(
        @NotBlank(message = "Enter the diagnosis.")
        @Size(max = 300, message = "Use at most 300 characters for the diagnosis.")
        String diagnosis,

        @Size(max = 15, message = "Add at most 15 medicines.")
        List<@Valid Medicine> medicines,

        List<String> advice,

        List<String> tests,

        LocalDate followUpDate,

        @Size(max = 500, message = "Use at most 500 characters for notes.")
        String notes,

        Long version) {

    /** The most text the advice and tests boxes hold, line breaks included. */
    static final int ADVICE_MAX = 1500;
    static final int TESTS_MAX = 600;

    private static final Pattern BULLET = Pattern.compile("^[-•*]\\s*");

    public PrescriptionRequest {
        diagnosis = TextInputs.trim(diagnosis);
        medicines = medicines == null ? List.of()
                : medicines.stream().filter(Objects::nonNull).filter(m -> !m.blank()).toList();
        advice = lines(advice);
        tests = lines(tests);
        notes = TextInputs.optional(notes);
    }

    /** The length of the lines as the form's box holds them, one per line. */
    static int length(List<String> lines) {
        return String.join("\n", lines).length();
    }

    /** Each line trimmed, with a leading "-", "•" or "*" removed and blank lines dropped (the app's {@code lines}). */
    static List<String> lines(List<String> values) {
        if (values == null) {
            return List.of();
        }
        List<String> out = new ArrayList<>();
        for (String value : values) {
            if (value == null) {
                continue;
            }
            for (String line : value.split("\\R")) {
                String text = BULLET.matcher(line.trim()).replaceFirst("").trim();
                if (!text.isEmpty()) {
                    out.add(text);
                }
            }
        }
        return List.copyOf(out);
    }
}

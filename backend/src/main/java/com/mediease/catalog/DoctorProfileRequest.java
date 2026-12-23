package com.mediease.catalog;

import com.mediease.common.text.TextInputs;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * What a doctor edits on their profile page, all replaced at once, with the app's limits. Text is
 * trimmed and lists cleaned of blanks and repeats (ignoring case) before validation.
 *
 * @param videoFee required when video consultations are offered; ignored, and stored as none, when not
 * @param modes    {@code in-person}, {@code video} or both
 */
public record DoctorProfileRequest(
        @NotNull(message = "Write your bio in English and Hindi.")
        @Valid Bio bio,

        @NotNull(message = "Enter your clinic fee.")
        @Min(value = DoctorProfileRequest.FEE_MIN, message = "Enter a fee between ₹100 and ₹10,000.")
        @Max(value = DoctorProfileRequest.FEE_MAX, message = "Enter a fee between ₹100 and ₹10,000.")
        Integer fee,

        @Min(value = DoctorProfileRequest.FEE_MIN, message = "Enter a fee between ₹100 and ₹10,000.")
        @Max(value = DoctorProfileRequest.FEE_MAX, message = "Enter a fee between ₹100 and ₹10,000.")
        Integer videoFee,

        @Size(min = 1, message = "Offer at least one consultation type.")
        List<@Pattern(regexp = "in-person|video", message = "Choose in-person or video.") String> modes,

        @Size(min = 1, max = DoctorProfileRequest.MAX_ITEMS, message = "List 1 to 20 languages.")
        List<@Size(max = DoctorProfileRequest.ITEM_LENGTH, message = "Use at most 60 characters.") String> languages,

        @Size(max = DoctorProfileRequest.MAX_ITEMS, message = "List at most 20 areas of expertise.")
        List<@Size(max = DoctorProfileRequest.ITEM_LENGTH, message = "Use at most 60 characters.") String> expertise,

        @Size(max = DoctorProfileRequest.MAX_ITEMS, message = "List at most 20 services.")
        List<@Size(max = DoctorProfileRequest.ITEM_LENGTH, message = "Use at most 60 characters.") String> services,

        @Size(max = DoctorProfileRequest.MAX_ITEMS, message = "List at most 20 awards.")
        List<@Size(max = DoctorProfileRequest.AWARD_LENGTH, message = "Use at most 120 characters.") String> awards) {

    static final int FEE_MIN = 100;
    static final int FEE_MAX = 10_000;
    static final int MAX_ITEMS = 20;
    static final int ITEM_LENGTH = 60;
    /** An award names the body and year as well, as in "Excellence in Primary Care, … Forum, 2022". */
    static final int AWARD_LENGTH = 120;

    public DoctorProfileRequest {
        modes = TextInputs.labels(modes);
        languages = TextInputs.labels(languages);
        expertise = TextInputs.labels(expertise);
        services = TextInputs.labels(services);
        awards = TextInputs.labels(awards);
    }

    /** The bio in both languages. */
    public record Bio(
            @NotBlank(message = "Write your bio in English.")
            @Size(min = 40, max = 800, message = "Use 40 to 800 characters for your English bio.")
            String en,

            @NotBlank(message = "Write your bio in Hindi.")
            @Size(min = 20, max = 800, message = "Use 20 to 800 characters for your Hindi bio.")
            String hi) {

        public Bio {
            en = TextInputs.trim(en);
            hi = TextInputs.trim(hi);
        }
    }
}

package com.mediease.records;

import com.mediease.common.text.TextInputs;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;

/**
 * A record's details, as the upload form sends them. Every field is replaced on edit.
 *
 * @param memberId            the family member the record is about; none means the patient themselves
 * @param tags                short labels; blanks and repeats are dropped
 * @param values              lab report lines, shown as a table
 * @param sharedWithDoctorIds doctors who may open the record; on edit, none leaves the sharing as it is
 * @param version             the version the edit is based on; when given, a newer one fails with 409 conflict
 */
public record RecordRequest(
        @NotBlank(message = "Give the record a title.")
        @Size(max = 120, message = "Use at most 120 characters for the title.")
        String title,

        @NotBlank(message = "Choose the record type.")
        @Pattern(regexp = "prescription|lab-report|imaging|discharge-summary|vaccination|insurance|other",
                message = "Choose a record type from the list.")
        String type,

        @NotNull(message = "Enter the date on the record.")
        LocalDate date,

        String memberId,

        @Size(max = 80, message = "Use at most 80 characters for the doctor’s name.")
        String doctorName,

        @Size(max = 100, message = "Use at most 100 characters for the hospital or lab.")
        String facility,

        @Size(max = 8, message = "Use at most 8 tags.")
        List<@Size(max = 30, message = "Use at most 30 characters per tag.") String> tags,

        @Size(max = 500, message = "Use at most 500 characters for notes.")
        String notes,

        @Size(max = 50, message = "Add at most 50 values.")
        List<@NotNull @Valid LabValue> values,

        @Size(max = 50, message = "Share with at most 50 doctors.")
        List<String> sharedWithDoctorIds,

        Long version) {

    public RecordRequest {
        title = TextInputs.trim(title);
        type = TextInputs.trim(type);
        memberId = TextInputs.optional(memberId);
        doctorName = TextInputs.optional(doctorName);
        facility = TextInputs.optional(facility);
        tags = TextInputs.labels(tags);
        notes = TextInputs.optional(notes);
        values = values == null || values.isEmpty() ? null : values;
        sharedWithDoctorIds = sharedWithDoctorIds == null ? null : TextInputs.labels(sharedWithDoctorIds);
    }
}

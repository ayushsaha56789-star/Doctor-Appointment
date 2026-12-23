package com.mediease.appointment;

import com.mediease.common.text.TextInputs;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;

/**
 * A booking, as the booking flow sends it. The server works out the price, the status and the
 * length of the visit itself.
 *
 * @param memberId              a family member; absent when the patient books for themselves
 * @param time                  {@code HH:mm} in the hospital's time zone
 * @param sharedRecordIds       the patient's records to share with the doctor
 * @param methodLabel           how the method is shown, e.g. "UPI · demo@upi" (never a full card number)
 * @param followUpOf            the patient's earlier appointment this visit follows up
 * @param reminderMinutesBefore 30, 60 (the default) or 1440; a preference only, nothing is sent
 * @param simulateFailure       demo switch: the simulated payment fails and nothing is booked
 */
public record BookingRequest(
        @NotBlank(message = "Choose a doctor.")
        @Size(max = 40, message = "Choose a doctor.")
        String doctorId,

        @Size(max = 40, message = "Choose someone from your family list.")
        String memberId,

        @NotNull(message = "Pick a date.")
        LocalDate date,

        @NotBlank(message = "Pick a time.")
        @Pattern(regexp = Fields.TIME, message = Fields.TIME_MESSAGE)
        String time,

        @NotBlank(message = Fields.MODE_MESSAGE)
        @Pattern(regexp = Fields.MODE, message = Fields.MODE_MESSAGE)
        String mode,

        @NotBlank(message = "Tell the doctor why you are booking.")
        @Size(min = 3, max = 300, message = "Use 3 to 300 characters.")
        String reason,

        @Size(max = 20, message = "Pick at most 20 symptoms.")
        List<@Size(max = 40, message = "Use at most 40 characters for a symptom.") String> symptoms,

        @Size(max = 1000, message = "Use at most 1000 characters.")
        String notes,

        @Size(max = 50, message = "Share at most 50 records.")
        List<@Size(max = 40, message = "Choose records from your own list.") String> sharedRecordIds,

        @NotBlank(message = Fields.METHOD_MESSAGE)
        @Pattern(regexp = Fields.METHOD, message = Fields.METHOD_MESSAGE)
        String method,

        @Size(max = 60, message = "Use at most 60 characters.")
        String methodLabel,

        @Size(max = 20, message = "This coupon code isn't valid.")
        String coupon,

        @Size(max = 40, message = "Choose one of your own appointments.")
        String followUpOf,

        Integer reminderMinutesBefore,

        Boolean simulateFailure) {

    public BookingRequest {
        doctorId = TextInputs.trim(doctorId);
        memberId = TextInputs.optional(memberId);
        time = TextInputs.trim(time);
        mode = TextInputs.trim(mode);
        reason = TextInputs.trim(reason);
        symptoms = TextInputs.labels(symptoms);
        notes = TextInputs.optional(notes);
        sharedRecordIds = sharedRecordIds == null ? List.of()
                : sharedRecordIds.stream().map(TextInputs::optional).filter(Objects::nonNull).distinct().toList();
        method = TextInputs.trim(method);
        methodLabel = TextInputs.optional(methodLabel);
        coupon = TextInputs.optional(coupon);
        followUpOf = TextInputs.optional(followUpOf);
    }
}

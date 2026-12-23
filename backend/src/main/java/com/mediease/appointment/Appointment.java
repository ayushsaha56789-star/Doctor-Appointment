package com.mediease.appointment;

import com.mediease.common.api.L10n;
import com.mediease.payment.SimulatedPayments.Party;
import com.mediease.policy.Policies;
import com.mediease.policy.Policies.Price;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;

/**
 * An appointment as the lifecycle rules see it, with the accounts to notify. Read with the row
 * locked, so a change is decided on the current state.
 */
record Appointment(String id, String code, String patientId, String patientUserId, String memberId, String patientName,
                   String doctorId, String doctorUserId, String doctorName, LocalDate date, LocalTime time,
                   Instant startsAt, Instant endsAt, String mode, String status, int fee, int platformFee, int discount,
                   String coupon, int total, String paymentStatus, int rescheduleCount, String hospitalName,
                   Integer reminderMinutesBefore, Instant createdAt) {

    /** Pending or confirmed: it still holds the doctor's time. */
    boolean active() {
        return Policies.HOLDS_SLOT.contains(status);
    }

    /** Whether its start time has come. */
    boolean started(Instant now) {
        return !now.isBefore(startsAt);
    }

    boolean video() {
        return "video".equals(mode);
    }

    /** "Fri, 18 Dec · 10:30 AM" in both languages. */
    L10n when() {
        return SlotText.of(date, time);
    }

    /** How the activity log names it. */
    String target() {
        return "Appointment " + code;
    }

    Party party() {
        return new Party(id, patientId, doctorId);
    }

    Price price() {
        return new Price(fee, platformFee, discount, total, coupon);
    }

    String patientLink() {
        return "/patient/appointments/" + id;
    }
}

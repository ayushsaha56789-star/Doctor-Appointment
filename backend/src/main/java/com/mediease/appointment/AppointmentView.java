package com.mediease.appointment;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * An appointment as the app shows it: the prototype's {@code Appointment}, plus the doctor's and
 * hospital's names and the start and end instants. Dates and times are wall-clock in the
 * hospital's zone. Amounts are whole rupees, and every payment is simulated.
 *
 * @param paymentId the simulated payment, absent until something is paid
 * @param history   the timeline, oldest first
 */
public record AppointmentView(String id, String code, String patientId, String memberId, String patientName,
                              String doctorId, String doctorName, String hospitalId, String hospitalName, LocalDate date,
                              String time, int durationMin, Instant startsAt, Instant endsAt, String mode, String status,
                              String reason, List<String> symptoms, String notes, List<String> sharedRecordIds, int fee,
                              int platformFee, int discount, String coupon, int total, String paymentStatus,
                              String paymentId, int rescheduleCount, List<Event> history, String cancelReason,
                              String cancelledBy, String rejectReason, String followUpOf, LocalDate followUpDate,
                              String prescriptionId, String consultationNoteId, String reviewId,
                              Integer reminderMinutesBefore, Instant createdAt, Instant updatedAt) {

    /**
     * One step of the timeline.
     *
     * @param by {@code patient}, {@code doctor}, {@code admin} or {@code system}
     */
    public record Event(Instant at, String type, String by, String note) {
    }

    AppointmentView withHistory(List<Event> events) {
        return new AppointmentView(id, code, patientId, memberId, patientName, doctorId, doctorName, hospitalId,
                hospitalName, date, time, durationMin, startsAt, endsAt, mode, status, reason, symptoms, notes,
                sharedRecordIds, fee, platformFee, discount, coupon, total, paymentStatus, paymentId, rescheduleCount,
                List.copyOf(events), cancelReason, cancelledBy, rejectReason, followUpOf, followUpDate, prescriptionId,
                consultationNoteId, reviewId, reminderMinutesBefore, createdAt, updatedAt);
    }
}

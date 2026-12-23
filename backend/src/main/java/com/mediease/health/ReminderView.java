package com.mediease.health;

import java.time.Instant;
import java.time.LocalDate;

/**
 * A reminder: the prototype's {@code Reminder}, plus its version. Reminders are shown in the app
 * only; nothing is sent by SMS or email.
 *
 * @param time          "HH:mm", or none for an all-day reminder
 * @param appointmentId set for reminders a booking created
 */
public record ReminderView(String id, String patientId, String memberId, String type, String title, LocalDate date,
                           String time, String notes, String repeat, boolean done, String appointmentId,
                           Instant createdAt, long version) {
}

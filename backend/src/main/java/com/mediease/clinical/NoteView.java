package com.mediease.clinical;

import java.time.Instant;

/**
 * The doctor's notes for a visit, as the doctor sees them.
 *
 * @param privateNote the doctor's own note; patients never get it
 */
public record NoteView(String id, String appointmentId, String doctorId, String patientId, String chiefComplaint,
                       String observations, Vitals vitals, String plan, String privateNote, Instant createdAt,
                       long version) {
}

package com.mediease.clinical;

import java.time.Instant;

/** The doctor's notes for a visit, as the patient sees them: never with the doctor's private note. */
public record VisitNoteView(String chiefComplaint, String observations, Vitals vitals, String plan, Instant createdAt) {
}

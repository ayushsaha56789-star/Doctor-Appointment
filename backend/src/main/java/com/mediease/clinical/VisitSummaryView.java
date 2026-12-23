package com.mediease.clinical;

import java.time.LocalDate;

/**
 * A visit's outcome as the patient sees it.
 *
 * @param note         the doctor's notes without the private note; absent until written
 * @param prescription absent until written
 * @param followUpDate the follow-up the doctor suggested: the visit's, else the prescription's
 */
public record VisitSummaryView(VisitRef visit, String doctorName, VisitNoteView note, PrescriptionView prescription,
                               LocalDate followUpDate) {
}

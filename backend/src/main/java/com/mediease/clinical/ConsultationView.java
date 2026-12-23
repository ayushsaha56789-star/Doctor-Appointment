package com.mediease.clinical;

/**
 * A visit on the doctor's consultation page.
 *
 * @param editable     whether notes and the prescription can be saved: the visit is confirmed or completed
 * @param note         the notes, with the private note; absent until written
 * @param prescription absent until written
 */
public record ConsultationView(VisitRef visit, boolean editable, NoteView note, PrescriptionView prescription) {
}

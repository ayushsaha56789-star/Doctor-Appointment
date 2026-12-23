package com.mediease.clinical;

/** One booking in a patient's history with the doctor, with its notes and prescription when written. */
public record HistoryEntry(VisitRef visit, boolean upcoming, NoteView note, PrescriptionView prescription) {
}

package com.mediease.records;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * A record shared with the signed-in doctor. It names the patient (and the family member it is
 * about) and leaves out who else it is shared with.
 */
public record DoctorRecordView(String id, String patientId, String patientName, String memberId, String memberName,
                               String title, String type, LocalDate date, String doctorName, String facility,
                               List<String> tags, String notes, RecordFileView file, List<LabValue> values, String source,
                               String appointmentId, Instant createdAt) {

    static DoctorRecordView of(RecordRow row) {
        return new DoctorRecordView(row.id(), row.patientId(), row.patientName(), row.memberId(), row.memberName(),
                row.title(), row.type(), row.date(), row.doctorName(), row.facility(), row.tags(), row.notes(),
                row.file(), row.values(), row.source(), row.appointmentId(), row.createdAt());
    }
}

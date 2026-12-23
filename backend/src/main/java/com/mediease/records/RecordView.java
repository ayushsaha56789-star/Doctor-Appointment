package com.mediease.records;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** A record as its patient sees it: the prototype's {@code MedicalRecord}, plus its version. */
public record RecordView(String id, String patientId, String memberId, String title, String type, LocalDate date,
                         String doctorName, String facility, List<String> tags, String notes, RecordFileView file,
                         List<LabValue> values, List<String> sharedWithDoctorIds, String source, String appointmentId,
                         Instant createdAt, long version) {

    static RecordView of(RecordRow row) {
        return new RecordView(row.id(), row.patientId(), row.memberId(), row.title(), row.type(), row.date(),
                row.doctorName(), row.facility(), row.tags(), row.notes(), row.file(), row.values(),
                row.sharedWithDoctorIds(), row.source(), row.appointmentId(), row.createdAt(), row.version());
    }
}

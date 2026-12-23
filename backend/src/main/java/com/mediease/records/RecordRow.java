package com.mediease.records;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** A medical record as read from the database, with the names the doctor view shows. */
record RecordRow(String id, String patientId, String patientName, String memberId, String memberName, String title,
                 String type, LocalDate date, String doctorName, String facility, List<String> tags, String notes,
                 String fileName, Long fileSize, String fileMime, boolean fileStored, List<LabValue> values,
                 List<String> sharedWithDoctorIds, String source, String appointmentId, Instant createdAt, long version) {

    RecordFileView file() {
        return fileName == null ? null : new RecordFileView(fileName, fileSize == null ? 0 : fileSize, fileMime, fileStored);
    }
}

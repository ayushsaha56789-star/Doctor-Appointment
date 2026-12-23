package com.mediease.records;

import com.mediease.activity.ActivityLog;
import com.mediease.activity.ActivityLog.Level;
import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import com.mediease.common.id.Ids;
import com.mediease.common.time.ClinicTime;
import com.mediease.patient.FamilyMembers;
import com.mediease.patient.PatientRef;
import java.time.Clock;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

/** A patient's medical records: details, the file, and which doctors may open them. */
@Service
public class RecordService {

    /** The {@code memberId} filter value for records about the account holder. */
    static final String SELF = "self";

    private final RecordRepository records;
    private final RecordFileStore files;
    private final RecordUploads uploads;
    private final RecordsProperties properties;
    private final FamilyMembers family;
    private final ActivityLog activity;
    private final Clock clock;

    RecordService(RecordRepository records, RecordFileStore files, RecordUploads uploads, RecordsProperties properties,
                  FamilyMembers family, ActivityLog activity, Clock clock) {
        this.records = records;
        this.files = files;
        this.uploads = uploads;
        this.properties = properties;
        this.family = family;
        this.activity = activity;
        this.clock = clock;
    }

    /** Newest first. {@code memberId} "self" gives the account holder's own records. */
    @Transactional(readOnly = true)
    public List<RecordView> list(PatientRef me, String memberId) {
        boolean self = SELF.equals(memberId);
        return records.list(me.id(), self, self ? null : memberId).stream().map(RecordView::of).toList();
    }

    @Transactional(readOnly = true)
    public RecordView get(PatientRef me, String id) {
        return RecordView.of(require(me, id));
    }

    /** Adds a record, with or without a file. */
    @Transactional
    public RecordView create(PatientRef me, RecordRequest in, MultipartFile upload) {
        requireNotFuture(in);
        family.requireActive(me.id(), in.memberId());
        UploadedFile file = upload == null ? null : uploads.check(upload);
        List<String> doctors = in.sharedWithDoctorIds() == null ? List.of()
                : checkDoctors(in.sharedWithDoctorIds(), List.of(), "sharedWithDoctorIds");
        if (file != null) {
            requireRoom(me.id(), file.size(), 0);
        }
        String id = Ids.newId("r");
        records.insert(id, me.id(), in, file, clock.instant());
        if (file != null) {
            files.put(id, file.content(), clock.instant());
        }
        if (!doctors.isEmpty()) {
            records.replaceShares(id, doctors);
        }
        activity.record(me.actor(), "record.uploaded", in.title());
        return RecordView.of(require(me, id));
    }

    /** Replaces the details. The file stays; sharing changes only when {@code sharedWithDoctorIds} is sent. */
    @Transactional
    public RecordView update(PatientRef me, String id, RecordRequest in) {
        RecordRow current = require(me, id);
        requireNotFuture(in);
        if (in.memberId() != null && !in.memberId().equals(current.memberId())) {
            family.requireActive(me.id(), in.memberId());
        }
        List<String> doctors = in.sharedWithDoctorIds() == null ? null
                : checkDoctors(in.sharedWithDoctorIds(), current.sharedWithDoctorIds(), "sharedWithDoctorIds");
        if (!records.updateDetails(me.id(), id, in)) {
            throw new ApiException(ErrorCode.CONFLICT);
        }
        if (doctors != null && !Set.copyOf(doctors).equals(Set.copyOf(current.sharedWithDoctorIds()))) {
            records.replaceShares(id, doctors);
            logSharing(me, current.title(), doctors.size());
        }
        return RecordView.of(require(me, id));
    }

    /** Deletes the record with its file, its sharing and its access log. */
    @Transactional
    public void delete(PatientRef me, String id) {
        String title = records.delete(me.id(), id).orElseThrow(RecordService::recordNotFound);
        activity.record(me.actor(), "record.deleted", title);
    }

    /** Attaches a file to the record, replacing the one it had. */
    @Transactional
    public RecordView putFile(PatientRef me, String id, MultipartFile upload) {
        RecordRow current = require(me, id);
        UploadedFile file = uploads.check(upload);
        requireRoom(me.id(), file.size(), files.size(id));
        files.put(id, file.content(), clock.instant());
        records.setFile(id, file);
        activity.record(me.actor(), "record.uploaded", current.title(), "File replaced", Level.INFO);
        return RecordView.of(require(me, id));
    }

    /** Removes the record's file; the details stay. */
    @Transactional
    public RecordView removeFile(PatientRef me, String id) {
        RecordRow current = require(me, id);
        if (current.fileName() == null) {
            throw ApiException.notFound("This record has no file.", "इस रिकॉर्ड में कोई फ़ाइल नहीं है।");
        }
        files.delete(id);
        records.setFile(id, null);
        return RecordView.of(require(me, id));
    }

    @Transactional(readOnly = true)
    public StoredFile file(PatientRef me, String id) {
        return storedFile(require(me, id));
    }

    /** Sets exactly which doctors may open the record. Only active doctors can be added. */
    @Transactional
    public RecordView share(PatientRef me, String id, List<String> doctorIds) {
        RecordRow current = require(me, id);
        List<String> doctors = checkDoctors(doctorIds, current.sharedWithDoctorIds(), "doctorIds");
        records.replaceShares(id, doctors);
        logSharing(me, current.title(), doctors.size());
        return RecordView.of(require(me, id));
    }

    /** When doctors opened the record or downloaded its file, newest first (the last 100). */
    @Transactional(readOnly = true)
    public List<RecordAccessView> accessLog(PatientRef me, String id) {
        require(me, id);
        return records.accessLog(id);
    }

    // ---- Shared with DoctorRecordService -----------------------------------------------------

    StoredFile storedFile(RecordRow row) {
        if (row.fileName() == null) {
            throw ApiException.notFound("This record has no file.", "इस रिकॉर्ड में कोई फ़ाइल नहीं है।");
        }
        byte[] content = files.get(row.id()).orElseThrow(() -> ApiException.notFound(
                "This record’s file is not stored on the server.", "इस रिकॉर्ड की फ़ाइल सर्वर पर नहीं है।"));
        return new StoredFile(row.fileName(), row.fileMime(), content);
    }

    static ApiException recordNotFound() {
        return ApiException.notFound("This record was not found.", "यह रिकॉर्ड नहीं मिला।");
    }

    // ---- Rules -------------------------------------------------------------------------------

    private RecordRow require(PatientRef me, String id) {
        return records.find(me.id(), id).orElseThrow(RecordService::recordNotFound);
    }

    private void requireNotFuture(RecordRequest in) {
        if (in.date().isAfter(ClinicTime.today(clock, ClinicTime.INDIA))) {
            throw ApiException.invalidFields(Map.of("date", "The record date can’t be in the future."));
        }
    }

    /** 507 storage-full when adding {@code adding} bytes in place of {@code replacing} would pass the limit. */
    private void requireRoom(String patientId, long adding, long replacing) {
        records.lockPatient(patientId);
        long used = files.usedBytes(patientId);
        if (used - replacing + adding > properties.storagePerPatient().toBytes()) {
            throw new ApiException(ErrorCode.STORAGE_FULL);
        }
    }

    /** The requested doctors, if each is active or already has the record. 400 on {@code field} otherwise. */
    private List<String> checkDoctors(List<String> requested, List<String> alreadyShared, String field) {
        Set<String> allowed = new HashSet<>(records.activeDoctors(requested));
        allowed.addAll(alreadyShared);
        if (!allowed.containsAll(requested)) {
            throw ApiException.invalidFields(Map.of(field, "Choose doctors who are on MediEase."));
        }
        return requested.stream().filter(Objects::nonNull).toList();
    }

    private void logSharing(PatientRef me, String title, int doctors) {
        activity.record(me.actor(), "record.shared", title,
                doctors == 0 ? "Not shared with any doctor" : "Shared with " + doctors + (doctors == 1 ? " doctor" : " doctors"),
                Level.INFO);
    }
}

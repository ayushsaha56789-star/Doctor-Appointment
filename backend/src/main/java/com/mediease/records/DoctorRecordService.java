package com.mediease.records;

import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import java.time.Clock;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Records patients have shared with the signed-in doctor. A record that is not shared with them
 * is answered as not found, the same as one that does not exist. Each opening and each download
 * is written to the record's access log, which its patient can read.
 */
@Service
public class DoctorRecordService {

    private record DoctorRef(String id, String userId) {
    }

    private final RecordRepository records;
    private final RecordService patientRecords;
    private final JdbcClient jdbc;
    private final Clock clock;

    DoctorRecordService(RecordRepository records, RecordService patientRecords, JdbcClient jdbc, Clock clock) {
        this.records = records;
        this.patientRecords = patientRecords;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<DoctorRecordView> list(Jwt jwt, String patientId) {
        return records.sharedWith(doctor(jwt).id(), patientId).stream().map(DoctorRecordView::of).toList();
    }

    @Transactional
    public DoctorRecordView get(Jwt jwt, String id) {
        DoctorRef doctor = doctor(jwt);
        RecordRow row = records.findShared(doctor.id(), id).orElseThrow(RecordService::recordNotFound);
        records.logAccess(id, doctor.userId(), "viewed", clock.instant());
        return DoctorRecordView.of(row);
    }

    @Transactional
    public StoredFile file(Jwt jwt, String id) {
        DoctorRef doctor = doctor(jwt);
        RecordRow row = records.findShared(doctor.id(), id).orElseThrow(RecordService::recordNotFound);
        StoredFile file = patientRecords.storedFile(row);
        records.logAccess(id, doctor.userId(), "downloaded", clock.instant());
        return file;
    }

    private DoctorRef doctor(Jwt jwt) {
        return jdbc.sql("select id, user_id from doctors where user_id = :userId")
                .param("userId", jwt.getSubject())
                .query((rs, n) -> new DoctorRef(rs.getString("id"), rs.getString("user_id")))
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.SIGNED_OUT));
    }
}

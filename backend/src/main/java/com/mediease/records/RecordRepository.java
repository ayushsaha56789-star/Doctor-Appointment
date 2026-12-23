package com.mediease.records;

import com.mediease.common.db.DbJson;
import com.mediease.common.db.Rows;
import com.mediease.common.id.Ids;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** SQL for medical records, who they are shared with and who opened them. */
@Repository
class RecordRepository {

    private static final String SELECT = """
            select r.id, r.patient_id, p.name as patient_name, r.member_id, m.name as member_name, r.title, r.type,
                   r.date, r.doctor_name, r.facility, r.tags, r.notes, r.file_name, r.file_size, r.file_mime,
                   exists (select 1 from record_files f where f.record_id = r.id) as file_stored, r.lab_values,
                   array(select s.doctor_id from record_shares s where s.record_id = r.id order by s.doctor_id) as shared,
                   r.source, r.appointment_id, r.created_at, r.version
            from medical_records r
            join patients p on p.id = r.patient_id
            left join family_members m on m.id = r.member_id
            """;

    private static final String NEWEST_FIRST = " order by r.date desc, r.created_at desc, r.id";

    private final JdbcClient jdbc;
    private final DbJson json;

    RecordRepository(JdbcClient jdbc, DbJson json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    // ---- Patient side ------------------------------------------------------------------------

    /** All of a patient's records; with {@code onlySelf} or a member id, only those about that person. */
    List<RecordRow> list(String patientId, boolean onlySelf, String memberId) {
        String filter = onlySelf ? " and r.member_id is null" : memberId != null ? " and r.member_id = :member" : "";
        var statement = jdbc.sql(SELECT + "where r.patient_id = :patient" + filter + NEWEST_FIRST).param("patient", patientId);
        if (!onlySelf && memberId != null) {
            statement = statement.param("member", memberId);
        }
        return statement.query(this::row).list();
    }

    Optional<RecordRow> find(String patientId, String id) {
        return jdbc.sql(SELECT + "where r.id = :id and r.patient_id = :patient")
                .param("id", id)
                .param("patient", patientId)
                .query(this::row)
                .optional();
    }

    void insert(String id, String patientId, RecordRequest in, UploadedFile file, Instant now) {
        jdbc.sql("""
                        insert into medical_records (id, patient_id, member_id, title, type, date, doctor_name, facility,
                                                     tags, notes, file_name, file_size, file_mime, lab_values, source,
                                                     created_at)
                        values (:id, :patient, :member, :title, :type, :date, :doctorName, :facility, %s, :notes,
                                :fileName, :fileSize, :fileMime, %s, 'uploaded', :now)
                        """.formatted(DbJson.textArray("tags"), DbJson.jsonb("values")))
                .param("id", id)
                .param("patient", patientId)
                .param("member", in.memberId())
                .param("title", in.title())
                .param("type", in.type())
                .param("date", in.date())
                .param("doctorName", in.doctorName())
                .param("facility", in.facility())
                .param("tags", json.write(in.tags()))
                .param("notes", in.notes())
                .param("fileName", file == null ? null : file.name())
                .param("fileSize", file == null ? null : file.size())
                .param("fileMime", file == null ? null : file.type().mime())
                .param("values", json.write(in.values()))
                .param("now", Rows.timestamp(now))
                .update();
    }

    /** False when the record is not the patient's or (with a version) has moved on. */
    boolean updateDetails(String patientId, String id, RecordRequest in) {
        String sql = """
                update medical_records set member_id = :member, title = :title, type = :type, date = :date,
                       doctor_name = :doctorName, facility = :facility, tags = %s, notes = :notes, lab_values = %s,
                       version = version + 1
                where id = :id and patient_id = :patient""".formatted(DbJson.textArray("tags"), DbJson.jsonb("values"));
        var statement = jdbc.sql(sql + (in.version() == null ? "" : " and version = :version"))
                .param("id", id)
                .param("patient", patientId)
                .param("member", in.memberId())
                .param("title", in.title())
                .param("type", in.type())
                .param("date", in.date())
                .param("doctorName", in.doctorName())
                .param("facility", in.facility())
                .param("tags", json.write(in.tags()))
                .param("notes", in.notes())
                .param("values", json.write(in.values()));
        if (in.version() != null) {
            statement = statement.param("version", in.version());
        }
        return statement.update() == 1;
    }

    /** Sets the file details shown with the record; all null when the file is removed. */
    void setFile(String id, UploadedFile file) {
        jdbc.sql("""
                        update medical_records set file_name = :name, file_size = :size, file_mime = :mime,
                               version = version + 1
                        where id = :id""")
                .param("id", id)
                .param("name", file == null ? null : file.name())
                .param("size", file == null ? null : file.size())
                .param("mime", file == null ? null : file.type().mime())
                .update();
    }

    /** The deleted record's title, or empty when it was not the patient's. Files, shares and the access log go with it. */
    Optional<String> delete(String patientId, String id) {
        return jdbc.sql("delete from medical_records where id = :id and patient_id = :patient returning title")
                .param("id", id)
                .param("patient", patientId)
                .query(String.class)
                .optional();
    }

    /** Takes the patient row's lock until the transaction ends, so the storage limit holds under races. */
    void lockPatient(String patientId) {
        jdbc.sql("select id from patients where id = :id for update").param("id", patientId).query(String.class).single();
    }

    /** Ids among {@code ids} of doctors whose accounts are active. */
    Set<String> activeDoctors(Collection<String> ids) {
        if (ids.isEmpty()) {
            return Set.of();
        }
        return Set.copyOf(jdbc.sql("select id from doctors where status = 'active' and id in (:ids)")
                .param("ids", ids)
                .query(String.class)
                .list());
    }

    void replaceShares(String id, Collection<String> doctorIds) {
        jdbc.sql("delete from record_shares where record_id = :id").param("id", id).update();
        for (String doctorId : doctorIds) {
            jdbc.sql("insert into record_shares (record_id, doctor_id) values (:id, :doctor)")
                    .param("id", id)
                    .param("doctor", doctorId)
                    .update();
        }
        jdbc.sql("update medical_records set version = version + 1 where id = :id").param("id", id).update();
    }

    List<RecordAccessView> accessLog(String id) {
        return jdbc.sql("""
                        select d.id as doctor_id, coalesce(d.name, u.name) as name, a.action, a.at
                        from record_access a
                        join users u on u.id = a.user_id
                        left join doctors d on d.user_id = a.user_id
                        where a.record_id = :id
                        order by a.at desc, a.id
                        limit 100""")
                .param("id", id)
                .query((rs, n) -> new RecordAccessView(rs.getString("doctor_id"), rs.getString("name"),
                        rs.getString("action"), Rows.instant(rs, "at")))
                .list();
    }

    // ---- Doctor side -------------------------------------------------------------------------

    /** Records shared with the doctor, newest first; with a patient id, only that patient's. */
    List<RecordRow> sharedWith(String doctorId, String patientId) {
        String sql = SELECT + """
                where exists (select 1 from record_shares s where s.record_id = r.id and s.doctor_id = :doctor)""";
        var statement = jdbc.sql(sql + (patientId == null ? "" : " and r.patient_id = :patient") + NEWEST_FIRST + " limit 500")
                .param("doctor", doctorId);
        if (patientId != null) {
            statement = statement.param("patient", patientId);
        }
        return statement.query(this::row).list();
    }

    Optional<RecordRow> findShared(String doctorId, String id) {
        return jdbc.sql(SELECT + """
                        where r.id = :id
                          and exists (select 1 from record_shares s where s.record_id = r.id and s.doctor_id = :doctor)""")
                .param("id", id)
                .param("doctor", doctorId)
                .query(this::row)
                .optional();
    }

    void logAccess(String recordId, String userId, String action, Instant at) {
        jdbc.sql("insert into record_access (id, record_id, user_id, action, at) values (:id, :record, :user, :action, :at)")
                .param("id", Ids.newId("ra"))
                .param("record", recordId)
                .param("user", userId)
                .param("action", action)
                .param("at", Rows.timestamp(at))
                .update();
    }

    // ---- Rows --------------------------------------------------------------------------------

    private RecordRow row(ResultSet rs, int n) throws SQLException {
        Long fileSize = rs.getObject("file_size", Long.class);
        return new RecordRow(rs.getString("id"), rs.getString("patient_id"), rs.getString("patient_name"),
                rs.getString("member_id"), rs.getString("member_name"), rs.getString("title"), rs.getString("type"),
                Rows.date(rs, "date"), rs.getString("doctor_name"), rs.getString("facility"), DbJson.strings(rs, "tags"),
                rs.getString("notes"), rs.getString("file_name"), fileSize, rs.getString("file_mime"),
                rs.getBoolean("file_stored"), json.readList(rs.getString("lab_values"), LabValue.class),
                DbJson.strings(rs, "shared"), rs.getString("source"), rs.getString("appointment_id"),
                Rows.instant(rs, "created_at"), rs.getLong("version"));
    }
}

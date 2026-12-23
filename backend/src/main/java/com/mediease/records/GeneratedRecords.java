package com.mediease.records;

import com.mediease.common.db.DbJson;
import com.mediease.common.db.Rows;
import com.mediease.common.id.Ids;
import com.mediease.common.text.TextInputs;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Records the app files for the patient itself, such as the prescription a doctor writes in a
 * visit. They show up in the patient's records like any other, marked as generated, and are
 * shared with the doctor who wrote them. Joins the caller's transaction and writes no activity.
 */
@Component
public class GeneratedRecords {

    private static final List<String> TAGS = List.of("MediEase");

    private final JdbcClient jdbc;
    private final DbJson json;
    private final Clock clock;

    GeneratedRecords(JdbcClient jdbc, DbJson json, Clock clock) {
        this.jdbc = jdbc;
        this.json = json;
        this.clock = clock;
    }

    /**
     * Files a prescription in the patient's records, as the app does: titled "Prescription ·
     * doctor", dated on the prescription, with the diagnosis as its notes, and shared with the doctor.
     *
     * @return the new record's id
     */
    @Transactional
    public String prescription(String patientId, String memberId, String appointmentId, String doctorId,
                               String doctorName, String facility, LocalDate date, String diagnosis) {
        String id = Ids.newId("r");
        jdbc.sql("""
                        insert into medical_records (id, patient_id, member_id, title, type, date, doctor_name, facility,
                                                     tags, notes, source, appointment_id, created_at)
                        values (:id, :patient, :member, :title, 'prescription', :date, :doctorName, :facility, %s, :notes,
                                'generated', :appointment, :now)
                        """.formatted(DbJson.textArray("tags")))
                .param("id", id)
                .param("patient", patientId)
                .param("member", memberId)
                .param("title", TextInputs.clip("Prescription · " + doctorName, 120))
                .param("date", date)
                .param("doctorName", TextInputs.clip(doctorName, 80))
                .param("facility", TextInputs.clip(facility, 120))
                .param("tags", json.write(TAGS))
                .param("notes", TextInputs.clip(diagnosis, 500))
                .param("appointment", appointmentId)
                .param("now", Rows.timestamp(clock.instant()))
                .update();
        jdbc.sql("insert into record_shares (record_id, doctor_id) values (:id, :doctor) on conflict do nothing")
                .param("id", id)
                .param("doctor", doctorId)
                .update();
        return id;
    }

    /**
     * Keeps the prescription's record in step when the doctor edits the diagnosis: its notes change
     * only while they still read the old diagnosis, so the patient's own edits stay.
     */
    @Transactional
    public void prescriptionChanged(String appointmentId, String oldDiagnosis, String newDiagnosis) {
        if (oldDiagnosis == null || oldDiagnosis.equals(newDiagnosis)) {
            return;
        }
        jdbc.sql("""
                        update medical_records set notes = :notes, version = version + 1
                         where appointment_id = :appointment and source = 'generated' and type = 'prescription'
                           and notes = :old""")
                .param("notes", TextInputs.clip(newDiagnosis, 500))
                .param("appointment", appointmentId)
                .param("old", TextInputs.clip(oldDiagnosis, 500))
                .update();
    }
}

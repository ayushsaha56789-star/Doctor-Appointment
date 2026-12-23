package com.mediease.health;

import com.mediease.common.db.DbJson;
import com.mediease.common.db.Rows;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** SQL for medicine reminders ({@code medicine_schedules}) and their dose log ({@code dose_logs}). */
@Repository
class MedicineRepository {

    private static final String SELECT = """
            select id, patient_id, member_id, prescription_id, medicine, dosage, timing, times, days, start_date,
                   end_date, instructions, active, created_at, version
            from medicine_schedules
            """;

    private final JdbcClient jdbc;
    private final DbJson json;

    MedicineRepository(JdbcClient jdbc, DbJson json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    /** Active ones first, then in the order they were added. */
    List<Schedule> list(String patientId, boolean onlySelf, String memberId, boolean activeOnly) {
        String filter = (onlySelf ? " and member_id is null" : memberId != null ? " and member_id = :member" : "")
                + (activeOnly ? " and active" : "");
        var statement = jdbc.sql(SELECT + "where patient_id = :patient" + filter
                        + " order by active desc, created_at, id")
                .param("patient", patientId);
        if (!onlySelf && memberId != null) {
            statement = statement.param("member", memberId);
        }
        return statement.query(MedicineRepository::row).list();
    }

    Optional<Schedule> find(String patientId, String id) {
        return jdbc.sql(SELECT + "where id = :id and patient_id = :patient")
                .param("id", id)
                .param("patient", patientId)
                .query(MedicineRepository::row)
                .optional();
    }

    void insert(String id, String patientId, NewSchedule in, Instant now) {
        jdbc.sql("insert into medicine_schedules (id, patient_id, member_id, prescription_id, medicine, dosage, timing,"
                        + " times, days, start_date, end_date, instructions, active, created_at)"
                        + " values (:id, :patient, :member, :prescription, :medicine, :dosage, :timing, "
                        + DbJson.textArray("times") + ", " + DbJson.textArray("days")
                        + ", :start, :end, :instructions, :active, :now)")
                .param("id", id)
                .param("patient", patientId)
                .param("member", in.memberId())
                .param("prescription", in.prescriptionId())
                .param("medicine", in.medicine())
                .param("dosage", in.dosage())
                .param("timing", in.timing())
                .param("times", json.write(in.times()))
                .param("days", json.write(in.days()))
                .param("start", in.startDate())
                .param("end", in.endDate())
                .param("instructions", in.instructions())
                .param("active", in.active())
                .param("now", Rows.timestamp(now))
                .update();
    }

    /** False when the reminder is not the patient's or (with a version) has moved on. The prescription link stays. */
    boolean update(String patientId, String id, NewSchedule in, Long version) {
        String sql = "update medicine_schedules set member_id = :member, medicine = :medicine, dosage = :dosage,"
                + " timing = :timing, times = " + DbJson.textArray("times") + ", days = " + DbJson.textArray("days")
                + ", start_date = :start, end_date = :end, instructions = :instructions, active = :active,"
                + " version = version + 1 where id = :id and patient_id = :patient"
                + (version == null ? "" : " and version = :version");
        var statement = jdbc.sql(sql)
                .param("id", id)
                .param("patient", patientId)
                .param("member", in.memberId())
                .param("medicine", in.medicine())
                .param("dosage", in.dosage())
                .param("timing", in.timing())
                .param("times", json.write(in.times()))
                .param("days", json.write(in.days()))
                .param("start", in.startDate())
                .param("end", in.endDate())
                .param("instructions", in.instructions())
                .param("active", in.active());
        if (version != null) {
            statement = statement.param("version", version);
        }
        return statement.update() == 1;
    }

    /** Deletes it with its dose log. */
    boolean delete(String patientId, String id) {
        return jdbc.sql("delete from medicine_schedules where id = :id and patient_id = :patient")
                .param("id", id)
                .param("patient", patientId)
                .update() == 1;
    }

    /** The patient's dose marks from {@code from} to {@code to}, both included, oldest first. */
    List<LoggedDose> logs(String patientId, LocalDate from, LocalDate to) {
        return jdbc.sql("""
                        select l.medicine_id, l.date, l.time, l.status, l.at
                        from dose_logs l
                        join medicine_schedules m on m.id = l.medicine_id
                        where m.patient_id = :patient and l.date between :from and :to
                        order by l.date, l.time, l.medicine_id""")
                .param("patient", patientId)
                .param("from", from)
                .param("to", to)
                .query(MedicineRepository::logRow)
                .list();
    }

    /** Dose marks of some medicines from {@code from} on, oldest first. */
    List<LoggedDose> logs(Collection<String> medicineIds, LocalDate from) {
        if (medicineIds.isEmpty()) {
            return List.of();
        }
        return jdbc.sql("""
                        select medicine_id, date, time, status, at
                        from dose_logs
                        where medicine_id in (:ids) and date >= :from
                        order by date, time""")
                .param("ids", medicineIds)
                .param("from", from)
                .query(MedicineRepository::logRow)
                .list();
    }

    /** Marks a dose, replacing an earlier mark. */
    void logDose(String medicineId, LocalDate date, String time, String status, Instant now) {
        jdbc.sql("""
                        insert into dose_logs (medicine_id, date, time, status, at)
                        values (:medicine, :date, :time, :status, :now)
                        on conflict (medicine_id, date, time) do update set status = excluded.status, at = excluded.at""")
                .param("medicine", medicineId)
                .param("date", date)
                .param("time", time)
                .param("status", status)
                .param("now", Rows.timestamp(now))
                .update();
    }

    void undoDose(String medicineId, LocalDate date, String time) {
        jdbc.sql("delete from dose_logs where medicine_id = :medicine and date = :date and time = :time")
                .param("medicine", medicineId)
                .param("date", date)
                .param("time", time)
                .update();
    }

    /** A prescription written for the patient or one of their family members. */
    Optional<PrescriptionMedicines> prescription(String patientId, String id) {
        return jdbc.sql("select id, member_id, medicines::text as medicines from prescriptions where id = :id and patient_id = :patient")
                .param("id", id)
                .param("patient", patientId)
                .query((rs, n) -> new PrescriptionMedicines(rs.getString("id"), rs.getString("member_id"),
                        json.readList(rs.getString("medicines"), PrescribedMedicine.class)))
                .optional();
    }

    /** Whether active reminders made from the prescription are already on the list. */
    boolean hasActiveFrom(String patientId, String prescriptionId) {
        return jdbc.sql("""
                        select exists (select 1 from medicine_schedules
                                       where patient_id = :patient and prescription_id = :prescription and active)""")
                .param("patient", patientId)
                .param("prescription", prescriptionId)
                .query(Boolean.class)
                .single();
    }

    private static Schedule row(ResultSet rs, int n) throws SQLException {
        return new Schedule(rs.getString("id"), rs.getString("patient_id"), rs.getString("member_id"),
                rs.getString("prescription_id"), rs.getString("medicine"), rs.getString("dosage"),
                rs.getString("timing"), DbJson.strings(rs, "times"), DbJson.strings(rs, "days"),
                Rows.date(rs, "start_date"), Rows.date(rs, "end_date"), rs.getString("instructions"),
                rs.getBoolean("active"), Rows.instant(rs, "created_at"), rs.getLong("version"));
    }

    private static LoggedDose logRow(ResultSet rs, int n) throws SQLException {
        return new LoggedDose(rs.getString("medicine_id"), Rows.date(rs, "date"), rs.getString("time"),
                rs.getString("status"), Rows.instant(rs, "at"));
    }
}

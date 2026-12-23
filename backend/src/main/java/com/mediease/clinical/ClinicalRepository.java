package com.mediease.clinical;

import com.mediease.common.db.DbJson;
import com.mediease.common.db.Rows;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Visits, consultation notes and prescriptions, in plain SQL. */
@Repository
class ClinicalRepository {

    private static final String VISITS = """
            select a.id, a.code, a.status, a.date, a.time, a.mode, a.patient_id, a.member_id, a.patient_name, a.reason,
                   a.follow_up_date, a.follow_up_of, a.doctor_id, d.name as doctor_name, h.name as hospital_name, a.ends_at
              from appointments a
              join doctors d on d.id = a.doctor_id
              join hospitals h on h.id = a.hospital_id
            """;

    private static final String NEWEST_FIRST = " order by a.date desc, a.time desc, a.id desc";

    private static final String PRESCRIPTIONS = """
            select r.id, r.appointment_id, a.code, r.doctor_id, d.name as doctor_name, a.hospital_id,
                   h.name as hospital_name, r.patient_id, r.member_id, r.patient_name, r.date, r.diagnosis, r.medicines,
                   r.advice, r.tests, r.follow_up_date, r.notes, r.version
              from prescriptions r
              join appointments a on a.id = r.appointment_id
              join doctors d on d.id = r.doctor_id
              join hospitals h on h.id = a.hospital_id
            """;

    private static final String NOTES = """
            select id, appointment_id, doctor_id, patient_id, chief_complaint, observations, vitals, plan, private_note,
                   created_at, version
              from consultation_notes
            """;

    private final JdbcClient jdbc;
    private final DbJson json;

    ClinicalRepository(JdbcClient jdbc, DbJson json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    // ---- Visits ---------------------------------------------------------------------

    /** One of the doctor's visits; {@code lock} holds the row until the transaction ends. */
    Optional<Visit> doctorVisit(String doctorId, String id, boolean lock) {
        return jdbc.sql(VISITS + " where a.id = :id and a.doctor_id = :doctor" + (lock ? " for update of a" : ""))
                .param("id", id)
                .param("doctor", doctorId)
                .query((rs, n) -> visit(rs))
                .optional();
    }

    Optional<Visit> patientVisit(String patientId, String id) {
        return jdbc.sql(VISITS + " where a.id = :id and a.patient_id = :patient")
                .param("id", id)
                .param("patient", patientId)
                .query((rs, n) -> visit(rs))
                .optional();
    }

    /** The doctor's visits with one of the statuses, newest first. */
    List<Visit> doctorVisits(String doctorId, Collection<String> statuses) {
        return jdbc.sql(VISITS + " where a.doctor_id = :doctor and a.status in (:statuses)" + NEWEST_FIRST)
                .param("doctor", doctorId)
                .param("statuses", statuses)
                .query((rs, n) -> visit(rs))
                .list();
    }

    /** The doctor's visits with one of the patient's people, newest first. */
    List<Visit> doctorVisitsOf(String doctorId, String patientId, Collection<String> statuses) {
        return jdbc.sql(VISITS + " where a.doctor_id = :doctor and a.patient_id = :patient and a.status in (:statuses)"
                        + NEWEST_FIRST)
                .param("doctor", doctorId)
                .param("patient", patientId)
                .param("statuses", statuses)
                .query((rs, n) -> visit(rs))
                .list();
    }

    /**
     * The doctor's visits the follow-ups page can show: live follow-up bookings, visits that carry
     * a follow-up date or were completed since {@code since}, and the visits that live bookings follow up.
     */
    List<Visit> followUpVisits(String doctorId, LocalDate since) {
        return jdbc.sql(VISITS + """
                         where a.doctor_id = :doctor
                           and ((a.follow_up_of is not null and a.status in ('pending', 'confirmed', 'completed'))
                                or (a.status in ('confirmed', 'completed') and (a.follow_up_date is not null or a.date >= :since))
                                or a.id in (select b.follow_up_of from appointments b
                                             where b.doctor_id = :doctor and b.follow_up_of is not null
                                               and b.status in ('pending', 'confirmed', 'completed')))
                        """ + NEWEST_FIRST)
                .param("doctor", doctorId)
                .param("since", since)
                .query((rs, n) -> visit(rs))
                .list();
    }

    /** Sets the follow-up the doctor suggests after a visit. */
    void setFollowUp(String id, LocalDate date, Instant now) {
        jdbc.sql("update appointments set follow_up_date = :date, updated_at = :now, version = version + 1 where id = :id")
                .param("id", id)
                .param("date", date)
                .param("now", Rows.timestamp(now))
                .update();
    }

    /** Adds a step to the visit's timeline. */
    void event(String appointmentId, Instant at, String type, String by) {
        jdbc.sql("insert into appointment_events (appointment_id, at, type, actor) values (:id, :at, :type, :by)")
                .param("id", appointmentId)
                .param("at", Rows.timestamp(at))
                .param("type", type)
                .param("by", by)
                .update();
    }

    Optional<String> patientUserId(String patientId) {
        return jdbc.sql("select user_id from patients where id = :id")
                .param("id", patientId)
                .query(String.class)
                .optional();
    }

    // ---- Notes ----------------------------------------------------------------------

    Optional<NoteView> note(String appointmentId) {
        return jdbc.sql(NOTES + " where appointment_id = :id")
                .param("id", appointmentId)
                .query((rs, n) -> note(rs))
                .optional();
    }

    Map<String, NoteView> notes(Collection<String> appointmentIds) {
        if (appointmentIds.isEmpty()) {
            return Map.of();
        }
        return jdbc.sql(NOTES + " where appointment_id in (:ids)")
                .param("ids", appointmentIds)
                .query((rs, n) -> note(rs))
                .list()
                .stream()
                .collect(Collectors.toMap(NoteView::appointmentId, Function.identity()));
    }

    /** The notes as the patient may see them. The private note is not even read. */
    Optional<VisitNoteView> patientNote(String appointmentId) {
        return jdbc.sql("""
                        select chief_complaint, observations, vitals, plan, created_at
                          from consultation_notes where appointment_id = :id""")
                .param("id", appointmentId)
                .query((rs, n) -> new VisitNoteView(rs.getString("chief_complaint"), rs.getString("observations"),
                        json.read(rs.getString("vitals"), Vitals.class), rs.getString("plan"),
                        Rows.instant(rs, "created_at")))
                .optional();
    }

    void insertNote(String id, Visit visit, NoteRequest in, Instant now) {
        jdbc.sql("""
                        insert into consultation_notes (id, appointment_id, doctor_id, patient_id, chief_complaint,
                                                        observations, vitals, plan, private_note, created_at)
                        values (:id, :appointment, :doctor, :patient, :complaint, :observations, %s, :plan, :private, :now)
                        """.formatted(DbJson.jsonb("vitals")))
                .param("id", id)
                .param("appointment", visit.id())
                .param("doctor", visit.doctorId())
                .param("patient", visit.patientId())
                .param("complaint", in.chiefComplaint())
                .param("observations", in.observations())
                .param("vitals", json.write(in.vitals()))
                .param("plan", in.plan())
                .param("private", in.privateNote())
                .param("now", Rows.timestamp(now))
                .update();
    }

    /** False when {@code version} is given and the note has moved on. */
    boolean updateNote(String appointmentId, NoteRequest in) {
        return jdbc.sql("""
                        update consultation_notes
                           set chief_complaint = :complaint, observations = :observations, vitals = %s, plan = :plan,
                               private_note = :private, version = version + 1
                         where appointment_id = :appointment""".formatted(DbJson.jsonb("vitals"))
                        + (in.version() == null ? "" : " and version = :version"))
                .param("appointment", appointmentId)
                .param("complaint", in.chiefComplaint())
                .param("observations", in.observations())
                .param("vitals", json.write(in.vitals()))
                .param("plan", in.plan())
                .param("private", in.privateNote())
                .param("version", in.version())
                .update() == 1;
    }

    // ---- Prescriptions --------------------------------------------------------------

    Optional<PrescriptionView> prescription(String appointmentId) {
        return jdbc.sql(PRESCRIPTIONS + " where r.appointment_id = :id")
                .param("id", appointmentId)
                .query((rs, n) -> prescription(rs))
                .optional();
    }

    Map<String, PrescriptionView> prescriptions(Collection<String> appointmentIds) {
        if (appointmentIds.isEmpty()) {
            return Map.of();
        }
        Map<String, PrescriptionView> out = new HashMap<>();
        jdbc.sql(PRESCRIPTIONS + " where r.appointment_id in (:ids)")
                .param("ids", appointmentIds)
                .query((rs, n) -> prescription(rs))
                .list()
                .forEach(rx -> out.put(rx.appointmentId(), rx));
        return out;
    }

    /** Every prescription the doctor wrote, newest first. */
    List<PrescriptionView> doctorPrescriptions(String doctorId) {
        return jdbc.sql(PRESCRIPTIONS + " where r.doctor_id = :doctor order by r.date desc, r.id desc")
                .param("doctor", doctorId)
                .query((rs, n) -> prescription(rs))
                .list();
    }

    Optional<PrescriptionView> doctorPrescription(String doctorId, String id) {
        return jdbc.sql(PRESCRIPTIONS + " where r.id = :id and r.doctor_id = :doctor")
                .param("id", id)
                .param("doctor", doctorId)
                .query((rs, n) -> prescription(rs))
                .optional();
    }

    /**
     * The patient's prescriptions, newest first: everyone's when {@code self} is false and no
     * member is given, the account holder's own when {@code self}, else one family member's.
     */
    List<PrescriptionView> patientPrescriptions(String patientId, boolean self, String memberId) {
        String who = self ? " and r.member_id is null" : memberId != null ? " and r.member_id = :member" : "";
        return jdbc.sql(PRESCRIPTIONS + " where r.patient_id = :patient" + who + " order by r.date desc, r.id desc")
                .param("patient", patientId)
                .param("member", memberId)
                .query((rs, n) -> prescription(rs))
                .list();
    }

    Optional<PrescriptionView> patientPrescription(String patientId, String id) {
        return jdbc.sql(PRESCRIPTIONS + " where r.id = :id and r.patient_id = :patient")
                .param("id", id)
                .param("patient", patientId)
                .query((rs, n) -> prescription(rs))
                .optional();
    }

    void insertPrescription(String id, Visit visit, PrescriptionRequest in, LocalDate date) {
        jdbc.sql("""
                        insert into prescriptions (id, appointment_id, doctor_id, patient_id, member_id, patient_name, date,
                                                   diagnosis, medicines, advice, tests, follow_up_date, notes)
                        values (:id, :appointment, :doctor, :patient, :member, :name, :date, :diagnosis, %s, %s, %s,
                                :followUp, :notes)
                        """.formatted(DbJson.jsonb("medicines"), DbJson.textArray("advice"), DbJson.textArray("tests")))
                .param("id", id)
                .param("appointment", visit.id())
                .param("doctor", visit.doctorId())
                .param("patient", visit.patientId())
                .param("member", visit.memberId())
                .param("name", visit.patientName())
                .param("date", date)
                .param("diagnosis", in.diagnosis())
                .param("medicines", json.write(in.medicines()))
                .param("advice", json.write(in.advice()))
                .param("tests", json.write(in.tests()))
                .param("followUp", in.followUpDate())
                .param("notes", in.notes())
                .update();
    }

    /** False when {@code version} is given and the prescription has moved on. */
    boolean updatePrescription(String appointmentId, PrescriptionRequest in) {
        return jdbc.sql("""
                        update prescriptions
                           set diagnosis = :diagnosis, medicines = %s, advice = %s, tests = %s, follow_up_date = :followUp,
                               notes = :notes, version = version + 1
                         where appointment_id = :appointment""".formatted(DbJson.jsonb("medicines"),
                        DbJson.textArray("advice"), DbJson.textArray("tests"))
                        + (in.version() == null ? "" : " and version = :version"))
                .param("appointment", appointmentId)
                .param("diagnosis", in.diagnosis())
                .param("medicines", json.write(in.medicines()))
                .param("advice", json.write(in.advice()))
                .param("tests", json.write(in.tests()))
                .param("followUp", in.followUpDate())
                .param("notes", in.notes())
                .param("version", in.version())
                .update() == 1;
    }

    // ---- People ---------------------------------------------------------------------

    /** Account holders by id. */
    Map<String, Owner> owners(Collection<String> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        return jdbc.sql("""
                        select id, name, gender, dob, phone, city, blood_group, allergies, conditions, current_medications
                          from patients where id in (:ids)""")
                .param("ids", ids)
                .query((rs, n) -> new Owner(rs.getString("id"), rs.getString("name"), rs.getString("gender"),
                        Rows.date(rs, "dob"), rs.getString("phone"), rs.getString("city"), rs.getString("blood_group"),
                        DbJson.strings(rs, "allergies"), DbJson.strings(rs, "conditions"),
                        DbJson.strings(rs, "current_medications")))
                .list()
                .stream()
                .collect(Collectors.toMap(Owner::id, Function.identity()));
    }

    /** Family members by id, removed ones included, as they stay on past visits. */
    Map<String, Member> members(Collection<String> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        return jdbc.sql("""
                        select id, name, relation, gender, dob, phone, blood_group, allergies, conditions
                          from family_members where id in (:ids)""")
                .param("ids", ids)
                .query((rs, n) -> new Member(rs.getString("id"), rs.getString("name"), rs.getString("relation"),
                        rs.getString("gender"), Rows.date(rs, "dob"), rs.getString("phone"),
                        rs.getString("blood_group"), DbJson.strings(rs, "allergies"), DbJson.strings(rs, "conditions")))
                .list()
                .stream()
                .collect(Collectors.toMap(Member::id, Function.identity()));
    }

    record Owner(String id, String name, String gender, LocalDate dob, String phone, String city, String bloodGroup,
                 List<String> allergies, List<String> conditions, List<String> medications) {
    }

    record Member(String id, String name, String relation, String gender, LocalDate dob, String phone,
                  String bloodGroup, List<String> allergies, List<String> conditions) {
    }

    // ---- Rows -----------------------------------------------------------------------

    private static Visit visit(ResultSet rs) throws SQLException {
        return new Visit(rs.getString("id"), rs.getString("code"), rs.getString("status"), Rows.date(rs, "date"),
                Rows.time(rs, "time"), rs.getString("mode"), rs.getString("patient_id"), rs.getString("member_id"),
                rs.getString("patient_name"), rs.getString("reason"), Rows.date(rs, "follow_up_date"),
                rs.getString("follow_up_of"), rs.getString("doctor_id"), rs.getString("doctor_name"), rs.getString("hospital_name"),
                Rows.instant(rs, "ends_at"));
    }

    private NoteView note(ResultSet rs) throws SQLException {
        return new NoteView(rs.getString("id"), rs.getString("appointment_id"), rs.getString("doctor_id"),
                rs.getString("patient_id"), rs.getString("chief_complaint"), rs.getString("observations"),
                json.read(rs.getString("vitals"), Vitals.class), rs.getString("plan"), rs.getString("private_note"),
                Rows.instant(rs, "created_at"), rs.getLong("version"));
    }

    private PrescriptionView prescription(ResultSet rs) throws SQLException {
        List<Medicine> medicines = json.readList(rs.getString("medicines"), Medicine.class);
        return new PrescriptionView(rs.getString("id"), rs.getString("appointment_id"), rs.getString("code"),
                rs.getString("doctor_id"), rs.getString("doctor_name"), rs.getString("hospital_id"),
                rs.getString("hospital_name"), rs.getString("patient_id"), rs.getString("member_id"),
                rs.getString("patient_name"), Rows.date(rs, "date"), rs.getString("diagnosis"),
                medicines == null ? List.of() : List.copyOf(medicines), DbJson.strings(rs, "advice"),
                DbJson.strings(rs, "tests"), Rows.date(rs, "follow_up_date"), rs.getString("notes"),
                rs.getLong("version"));
    }
}

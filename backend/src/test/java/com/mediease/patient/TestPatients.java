package com.mediease.patient;

import com.mediease.common.id.Ids;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Fresh patient accounts for the B6 tests, written straight to the database (they never sign in;
 * tests use a token for the account id). Their ids start with {@code p-t-} and {@code u-t-}.
 */
public final class TestPatients {

    /** A test patient: the account id for {@code token(userId, "patient")} and the patient id. */
    public record TestPatient(String userId, String id, String email) {
    }

    private TestPatients() {
    }

    public static TestPatient create(JdbcClient jdbc) {
        String key = Ids.newId("t");
        TestPatient patient = new TestPatient("u-" + key, "p-" + key, key + "@example.test");
        jdbc.sql("""
                        insert into users (id, role, name, email, phone, password_hash, onboarded, created_at)
                        values (:id, 'patient', 'Test Patient', :email, '+91 90000 00001', 'not-a-hash', true, now())""")
                .param("id", patient.userId())
                .param("email", patient.email())
                .update();
        jdbc.sql("""
                        insert into patients (id, user_id, name, gender, dob, phone, email, city, created_at)
                        values (:id, :user, 'Test Patient', 'female', date '1990-05-01', '+91 90000 00001', :email,
                                'Pune', now())""")
                .param("id", patient.id())
                .param("user", patient.userId())
                .param("email", patient.email())
                .update();
        return patient;
    }

    /** A family member added straight to the database. */
    public static String member(JdbcClient jdbc, String patientId, String name) {
        String id = Ids.newId("f");
        jdbc.sql("""
                        insert into family_members (id, owner_id, name, relation, gender, dob, created_at)
                        values (:id, :owner, :name, 'child', 'male', date '2015-01-01', now())""")
                .param("id", id)
                .param("owner", patientId)
                .param("name", name)
                .update();
        return id;
    }

    /** A finished visit with d1 two days ago, so prescriptions and reminders can point at it. */
    public static String visit(JdbcClient jdbc, String patientId) {
        String id = Ids.newId("a");
        jdbc.sql("""
                        insert into appointments (id, code, patient_id, patient_name, doctor_id, hospital_id, date, time,
                                                  duration_min, starts_at, ends_at, mode, status, reason, fee,
                                                  platform_fee, total, payment_status, created_at, updated_at)
                        values (:id, :code, :patient, 'Test Patient', 'd1', 'h1', current_date - 2, time '10:00', 15,
                                now() - interval '2 days', now() - interval '2 days' + interval '15 minutes',
                                'in-person', 'completed', 'Test visit', 500, 0, 500, 'paid', now(), now())""")
                .param("id", id)
                .param("code", "T-" + Ids.shortCode(8))
                .param("patient", patientId)
                .update();
        return id;
    }

    /** A prescription from {@link #visit}, with {@code medicines} as the JSON array the doctor wrote. */
    public static String prescription(JdbcClient jdbc, String patientId, String memberId, String medicines) {
        String id = Ids.newId("rx");
        jdbc.sql("""
                        insert into prescriptions (id, appointment_id, doctor_id, patient_id, member_id, patient_name,
                                                   date, diagnosis, medicines)
                        values (:id, :appointment, 'd1', :patient, :member, 'Test Patient', current_date - 2,
                                'Test diagnosis', cast(:medicines as jsonb))""")
                .param("id", id)
                .param("appointment", visit(jdbc, patientId))
                .param("patient", patientId)
                .param("member", memberId)
                .param("medicines", medicines)
                .update();
        return id;
    }

    /**
     * Removes the dose marks, record shares and stored files of test patients. The DEMO DATA test
     * counts every dose mark and share, so tests that add them clean up after themselves.
     */
    public static void cleanUp(JdbcClient jdbc) {
        jdbc.sql("""
                delete from dose_logs where medicine_id in
                    (select id from medicine_schedules where patient_id like 'p-t-%')""").update();
        jdbc.sql("""
                delete from record_shares where record_id in
                    (select id from medical_records where patient_id like 'p-t-%')""").update();
        jdbc.sql("""
                delete from record_files where record_id in
                    (select id from medical_records where patient_id like 'p-t-%')""").update();
    }
}

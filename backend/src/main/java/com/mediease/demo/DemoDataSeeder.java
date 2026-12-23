package com.mediease.demo;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;

/**
 * Loads the DEMO DATA ({@code resources/demo/seed.json}, exported from the Angular prototype by
 * {@code scripts/export-seed.mjs}) so the API shows the same doctors, patients and history as the
 * prototype. Runs only when {@code mediease.demo-data.enabled=true} (default in the dev profile,
 * off in prod unless {@code MEDIEASE_DEMO_DATA=true}) and only into an empty database.
 * <p>
 * The seed was taken on a fixed day (its {@code anchor}). Every calendar date moves by the whole
 * days between that day and today, so "today's appointments" are today's; timestamps move by the
 * same number of days but never past now. Dates of birth and years in a doctor's education or
 * career do not move. Every seeded account gets the one demo password, stored as a BCrypt hash.
 */
@Component
@ConditionalOnProperty(name = "mediease.demo-data.enabled", havingValue = "true")
public class DemoDataSeeder implements ApplicationRunner {

    static final String SEED_PATH = "demo/seed.json";
    /** Serializes seeders on several instances starting at once (pg_advisory_xact_lock key). */
    private static final long LOCK_KEY = 0x4d45_4445_4d4fL;

    private static final Logger log = LoggerFactory.getLogger(DemoDataSeeder.class);

    private final JdbcClient jdbc;
    private final JsonMapper jsonMapper;
    private final PasswordEncoder passwordEncoder;
    private final Clock clock;
    private final TransactionTemplate transaction;
    private final DemoStatus status;

    public DemoDataSeeder(JdbcClient jdbc, JsonMapper jsonMapper, PasswordEncoder passwordEncoder, Clock clock,
                          PlatformTransactionManager transactionManager, DemoStatus status) {
        this.jdbc = jdbc;
        this.jsonMapper = jsonMapper;
        this.passwordEncoder = passwordEncoder;
        this.clock = clock;
        this.transaction = new TransactionTemplate(transactionManager);
        this.status = status;
    }

    @Override
    public void run(ApplicationArguments args) {
        Boolean loaded = transaction.execute(tx -> {
            jdbc.sql("select pg_advisory_xact_lock(:key)").param("key", LOCK_KEY).query((rs, i) -> 1).list();
            Integer users = jdbc.sql("select count(*) from users").query(Integer.class).single();
            if (users > 0) {
                log.debug("The database already has accounts: DEMO DATA not loaded");
                return false;
            }
            load(readSeed());
            return true;
        });
        if (Boolean.TRUE.equals(loaded)) {
            status.refresh();
        }
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> readSeed() {
        try (InputStream in = new ClassPathResource(SEED_PATH).getInputStream()) {
            return jsonMapper.readValue(in, Map.class);
        } catch (IOException e) {
            throw new UncheckedIOException("Could not read " + SEED_PATH, e);
        }
    }

    @SuppressWarnings("unchecked")
    private void load(Map<String, Object> seed) {
        Map<String, List<Map<String, Object>>> db = (Map<String, List<Map<String, Object>>>) seed.get("db");
        ZoneId zone = ZoneId.of((String) seed.get("timeZone"));
        Instant anchor = Instant.parse((String) seed.get("anchor"));
        Instant now = clock.instant();
        long shiftDays = ChronoUnit.DAYS.between(LocalDate.ofInstant(anchor, zone), LocalDate.ofInstant(now, zone));
        SeedShift.apply(db, anchor, shiftDays, now);

        String passwordHash = passwordEncoder.encode((String) seed.get("demoPassword"));
        insert(USERS, db.get("users"), Map.of("hash", passwordHash));
        insert(PATIENTS, db.get("patients"), Map.of());
        insert(FAMILY, db.get("family"), Map.of());
        insert(SPECIALIZATIONS, withOrder(db.get("specializations")), Map.of());
        insert(HOSPITALS, withOrder(db.get("hospitals")), Map.of("zone", zone.getId()));
        insert(DOCTORS, withOrder(db.get("doctors")), Map.of());
        insert(APPOINTMENTS, db.get("appointments"), Map.of());
        insert(APPOINTMENT_EVENTS, flatten(db.get("appointments"), "history", "appointmentId"), Map.of());
        insert(PAYMENTS, db.get("payments"), Map.of());
        insert(PRESCRIPTIONS, db.get("prescriptions"), Map.of());
        insert(CONSULTATION_NOTES, db.get("consultationNotes"), Map.of());
        insert(MEDICAL_RECORDS, db.get("records"), Map.of());
        insert(RECORD_SHARES, recordShares(db.get("records")), Map.of());
        insert(REVIEWS, db.get("reviews"), Map.of());
        insert(NOTIFICATIONS, db.get("notifications"), Map.of());
        insert(REMINDERS, db.get("reminders"), Map.of());
        insert(MEDICINES, db.get("medicines"), Map.of());
        insert(DOSE_LOGS, flatten(db.get("medicines"), "log", "medicineId"), Map.of());
        insert(ACTIVITY, db.get("activity"), Map.of());
        insert(TICKETS, db.get("tickets"), Map.of());

        List<DemoStatus.Account> accounts = ((List<Map<String, Object>>) seed.get("demoAccounts")).stream()
                .map(a -> new DemoStatus.Account((String) a.get("role"), (String) a.get("email")))
                .toList();
        DemoStatus.Seeded seeded = new DemoStatus.Seeded(now, anchor, shiftDays, accounts);
        jdbc.sql("insert into app_meta (key, value, updated_at) values (:key, cast(:value as jsonb), :now)")
                .param("key", DemoStatus.META_KEY)
                .param("value", jsonMapper.writeValueAsString(seeded))
                .param("now", java.sql.Timestamp.from(now))
                .update();

        log.info("Loaded the DEMO DATA: {} accounts, {} doctors, {} appointments (dates moved by {} days to today)",
                db.get("users").size(), db.get("doctors").size(), db.get("appointments").size(), shiftDays);
    }

    /** One insert ... select over all rows, which jsonb_to_recordset maps by their JSON keys. */
    private void insert(String sql, List<Map<String, Object>> rows, Map<String, Object> params) {
        if (rows == null || rows.isEmpty()) {
            return;
        }
        JdbcClient.StatementSpec statement = jdbc.sql(sql).param("rows", jsonMapper.writeValueAsString(rows));
        params.forEach(statement::param);
        int inserted = statement.update();
        if (inserted != rows.size()) {
            throw new IllegalStateException("DEMO DATA: inserted " + inserted + " of " + rows.size() + " rows: " + sql.lines().findFirst().orElse(sql));
        }
    }

    /** Adds the list position as {@code sortOrder}, so lists keep the prototype's order. */
    private static List<Map<String, Object>> withOrder(List<Map<String, Object>> rows) {
        for (int i = 0; i < rows.size(); i++) {
            rows.get(i).put("sortOrder", i);
        }
        return rows;
    }

    /** The rows of a nested list (an appointment's history, a medicine's dose log), with their parent's id. */
    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> flatten(List<Map<String, Object>> parents, String listField, String parentKey) {
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Map<String, Object> parent : parents) {
            if (parent.get(listField) instanceof List<?> children) {
                for (Object child : children) {
                    Map<String, Object> row = new LinkedHashMap<>((Map<String, Object>) child);
                    row.put(parentKey, parent.get("id"));
                    row.put("seq", rows.size());
                    rows.add(row);
                }
            }
        }
        return rows;
    }

    private static List<Map<String, Object>> recordShares(List<Map<String, Object>> records) {
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Map<String, Object> record : records) {
            if (record.get("sharedWithDoctorIds") instanceof List<?> doctorIds) {
                for (Object doctorId : doctorIds) {
                    rows.add(Map.of("recordId", record.get("id"), "doctorId", doctorId));
                }
            }
        }
        return rows;
    }

    // ---- SQL, in foreign-key order ---------------------------------------------------------------
    // Record definitions name the prototype's JSON keys; JSON arrays become text[] or date[].

    private static final String FROM = " from jsonb_to_recordset(cast(:rows as jsonb)) as r";

    private static final String USERS = """
            insert into users (id, role, name, email, phone, password_hash, status, onboarded, created_at, last_login_at)
            select id, role, name, email, phone, :hash, coalesce(status, 'active'), coalesce(onboarded, false),
                   "createdAt", "lastLoginAt"
            """ + FROM + """
            (id text, role text, name text, email text, phone text, status text, onboarded boolean,
             "createdAt" timestamptz, "lastLoginAt" timestamptz)
            """;

    private static final String PATIENTS = """
            insert into patients (id, user_id, name, gender, dob, phone, email, city, address, blood_group, height_cm,
                                  weight_kg, allergies, conditions, current_medications, emergency_contact, insurance,
                                  status, created_at)
            select id, "userId", name, gender, dob, phone, email, city, address, "bloodGroup", "heightCm", "weightKg",
                   coalesce(allergies, '{}'), coalesce(conditions, '{}'), coalesce("currentMedications", '{}'),
                   "emergencyContact", insurance, coalesce(status, 'active'), "createdAt"
            """ + FROM + """
            (id text, "userId" text, name text, gender text, dob date, phone text, email text, city text, address text,
             "bloodGroup" text, "heightCm" numeric, "weightKg" numeric, allergies text[], conditions text[],
             "currentMedications" text[], "emergencyContact" jsonb, insurance jsonb, status text, "createdAt" timestamptz)
            """;

    private static final String FAMILY = """
            insert into family_members (id, owner_id, name, relation, gender, dob, phone, blood_group, allergies, conditions,
                                        created_at)
            select id, "ownerId", name, relation, gender, dob, phone, "bloodGroup", coalesce(allergies, '{}'),
                   coalesce(conditions, '{}'), "createdAt"
            """ + FROM + """
            (id text, "ownerId" text, name text, relation text, gender text, dob date, phone text, "bloodGroup" text,
             allergies text[], conditions text[], "createdAt" timestamptz)
            """;

    private static final String SPECIALIZATIONS = """
            insert into specializations (id, name, specialist, description, icon, tone, common_concerns, active, sort_order)
            select id, name, specialist, description, icon, tone, coalesce("commonConcerns", '[]'), coalesce(active, true),
                   "sortOrder"
            """ + FROM + """
            (id text, name jsonb, specialist jsonb, description jsonb, icon text, tone text, "commonConcerns" jsonb,
             active boolean, "sortOrder" int)
            """;

    private static final String HOSPITALS = """
            insert into hospitals (id, name, kind, address, area, city, state, pincode, lat, lng, phone, emergency, open24x7,
                                   timings, beds, rating, review_count, specializations, facilities, established,
                                   description, time_zone, sort_order)
            select id, name, kind, address, area, city, state, pincode, lat, lng, phone, coalesce(emergency, false),
                   coalesce(open24x7, false), timings, beds, coalesce(rating, 0), coalesce("reviewCount", 0),
                   coalesce(specializations, '{}'), coalesce(facilities, '{}'), established, description, :zone,
                   "sortOrder"
            """ + FROM + """
            (id text, name text, kind text, address text, area text, city text, state text, pincode text,
             lat double precision, lng double precision, phone text, emergency boolean, open24x7 boolean, timings text,
             beds int, rating numeric, "reviewCount" int, specializations text[], facilities text[], established int,
             description jsonb, "sortOrder" int)
            """;

    private static final String DOCTORS = """
            insert into doctors (id, user_id, name, gender, specialization_id, sub_specialty, qualifications, registration_no,
                                 experience_years, languages, hospital_id, fee, video_fee, modes, rating, review_count,
                                 patients_served, bio, expertise, services, education, experience, awards, schedule,
                                 slot_minutes, blocked_dates, instant_booking, accepting_new_patients, status, joined_at,
                                 portrait, featured, sort_order)
            select id, "userId", name, gender, "specializationId", "subSpecialty", coalesce(qualifications, '{}'),
                   "registrationNo", coalesce("experienceYears", 0), coalesce(languages, '{}'), "hospitalId", fee,
                   "videoFee", modes, coalesce(rating, 0), coalesce("reviewCount", 0), coalesce("patientsServed", 0), bio,
                   coalesce(expertise, '{}'), coalesce(services, '{}'), coalesce(education, '[]'),
                   coalesce(experience, '[]'), coalesce(awards, '{}'), schedule, "slotMinutes",
                   coalesce("blockedDates", '{}'), coalesce("instantBooking", false), coalesce("acceptingNewPatients", true),
                   status, "joinedAt", portrait, coalesce(featured, false), "sortOrder"
            """ + FROM + """
            (id text, "userId" text, name text, gender text, "specializationId" text, "subSpecialty" text,
             qualifications text[], "registrationNo" text, "experienceYears" int, languages text[], "hospitalId" text,
             fee int, "videoFee" int, modes text[], rating numeric, "reviewCount" int, "patientsServed" int, bio jsonb,
             expertise text[], services text[], education jsonb, experience jsonb, awards text[], schedule jsonb,
             "slotMinutes" int, "blockedDates" date[], "instantBooking" boolean, "acceptingNewPatients" boolean,
             status text, "joinedAt" date, portrait jsonb, featured boolean, "sortOrder" int)
            """;

    /** starts_at and ends_at are the wall-clock date and time in the hospital's zone, plus the duration. */
    private static final String APPOINTMENTS = """
            insert into appointments (id, code, patient_id, member_id, patient_name, doctor_id, hospital_id, date, time,
                                      duration_min, starts_at, ends_at, mode, status, reason, symptoms, notes,
                                      shared_record_ids, fee, platform_fee, discount, coupon, total, payment_status,
                                      reschedule_count, cancel_reason, cancelled_by, reject_reason, follow_up_date,
                                      follow_up_of, reminder_minutes_before, created_at, updated_at)
            select r.id, r.code, r."patientId", r."memberId", r."patientName", r."doctorId", r."hospitalId", r.date, r.time,
                   r."durationMin",
                   ((r.date + r.time) at time zone h.time_zone),
                   ((r.date + r.time) at time zone h.time_zone) + make_interval(mins => r."durationMin"),
                   r.mode, r.status, r.reason, coalesce(r.symptoms, '{}'), r.notes, coalesce(r."sharedRecordIds", '{}'),
                   r.fee, r."platformFee", coalesce(r.discount, 0), r.coupon, r.total, r."paymentStatus",
                   coalesce(r."rescheduleCount", 0), r."cancelReason", r."cancelledBy", r."rejectReason", r."followUpDate",
                   r."followUpOf", r."reminderMinutesBefore", r."createdAt", r."updatedAt"
            """ + FROM + """
            (id text, code text, "patientId" text, "memberId" text, "patientName" text, "doctorId" text,
             "hospitalId" text, date date, time time, "durationMin" int, mode text, status text, reason text,
             symptoms text[], notes text, "sharedRecordIds" text[], fee int, "platformFee" int, discount int,
             coupon text, total int, "paymentStatus" text, "rescheduleCount" int, "cancelReason" text,
             "cancelledBy" text, "rejectReason" text, "followUpDate" date, "followUpOf" text,
             "reminderMinutesBefore" int, "createdAt" timestamptz, "updatedAt" timestamptz)
            join hospitals h on h.id = r."hospitalId"
            """;

    private static final String APPOINTMENT_EVENTS = """
            insert into appointment_events (appointment_id, at, type, actor, note)
            select "appointmentId", "at", "type", "by", note
            """ + FROM + """
            ("appointmentId" text, "at" timestamptz, "type" text, "by" text, note text, seq int)
            order by seq
            """;

    private static final String PAYMENTS = """
            insert into payments (id, appointment_id, patient_id, doctor_id, fee, platform_fee, discount, coupon, amount,
                                  method, method_label, status, txn_ref, created_at, refunded_at, refund_amount, simulated)
            select id, "appointmentId", "patientId", "doctorId", fee, "platformFee", coalesce(discount, 0), coupon, amount,
                   method, "methodLabel", status, "txnRef", "createdAt", "refundedAt", "refundAmount", true
            """ + FROM + """
            (id text, "appointmentId" text, "patientId" text, "doctorId" text, fee int, "platformFee" int,
             discount int, coupon text, amount int, method text, "methodLabel" text, status text, "txnRef" text,
             "createdAt" timestamptz, "refundedAt" timestamptz, "refundAmount" int)
            """;

    private static final String PRESCRIPTIONS = """
            insert into prescriptions (id, appointment_id, doctor_id, patient_id, member_id, patient_name, date, diagnosis,
                                       medicines, advice, tests, follow_up_date, notes)
            select id, "appointmentId", "doctorId", "patientId", "memberId", "patientName", date, diagnosis,
                   coalesce(medicines, '[]'), coalesce(advice, '{}'), coalesce(tests, '{}'), "followUpDate", notes
            """ + FROM + """
            (id text, "appointmentId" text, "doctorId" text, "patientId" text, "memberId" text, "patientName" text,
             date date, diagnosis text, medicines jsonb, advice text[], tests text[], "followUpDate" date, notes text)
            """;

    private static final String CONSULTATION_NOTES = """
            insert into consultation_notes (id, appointment_id, doctor_id, patient_id, chief_complaint, observations, vitals,
                                            plan, private_note, created_at)
            select id, "appointmentId", "doctorId", "patientId", "chiefComplaint", observations, vitals, plan,
                   "privateNote", "createdAt"
            """ + FROM + """
            (id text, "appointmentId" text, "doctorId" text, "patientId" text, "chiefComplaint" text,
             observations text, vitals jsonb, plan text, "privateNote" text, "createdAt" timestamptz)
            """;

    /** Only the file's name, size and type are seeded: the prototype's sample records have no content. */
    private static final String MEDICAL_RECORDS = """
            insert into medical_records (id, patient_id, member_id, title, type, date, doctor_name, facility, tags, notes,
                                         file_name, file_size, file_mime, lab_values, source, appointment_id, created_at)
            select id, "patientId", "memberId", title, type, date, "doctorName", facility, coalesce(tags, '{}'), notes,
                   file ->> 'name', (file ->> 'size')::bigint, file ->> 'mime', "values", source, "appointmentId",
                   "createdAt"
            """ + FROM + """
            (id text, "patientId" text, "memberId" text, title text, type text, date date, "doctorName" text,
             facility text, tags text[], notes text, file jsonb, "values" jsonb, source text, "appointmentId" text,
             "createdAt" timestamptz)
            """;

    private static final String RECORD_SHARES = """
            insert into record_shares (record_id, doctor_id)
            select "recordId", "doctorId"
            """ + FROM + """
            ("recordId" text, "doctorId" text)
            """;

    private static final String REVIEWS = """
            insert into reviews (id, doctor_id, patient_id, patient_name, appointment_id, rating, title, comment, tags, date,
                                 status, helpful_count, verified, reply_text, reply_date)
            select id, "doctorId", "patientId", "patientName", "appointmentId", rating, title, comment, coalesce(tags, '{}'),
                   date, status, coalesce("helpfulCount", 0), coalesce(verified, false), "doctorReply" ->> 'text',
                   ("doctorReply" ->> 'date')::date
            """ + FROM + """
            (id text, "doctorId" text, "patientId" text, "patientName" text, "appointmentId" text, rating int,
             title text, comment text, tags text[], date date, status text, "helpfulCount" int, verified boolean,
             "doctorReply" jsonb)
            """;

    private static final String NOTIFICATIONS = """
            insert into notifications (id, user_id, type, title, body, created_at, read, link, priority)
            select id, "userId", type, title, body, "createdAt", coalesce("read", false), link, coalesce(priority, 'normal')
            """ + FROM + """
            (id text, "userId" text, type text, title jsonb, body jsonb, "createdAt" timestamptz, "read" boolean,
             link text, priority text)
            """;

    private static final String REMINDERS = """
            insert into reminders (id, patient_id, member_id, appointment_id, type, title, date, time, notes, repeat, done,
                                   created_at)
            select id, "patientId", "memberId", "appointmentId", type, title, date, time, notes, coalesce("repeat", 'none'),
                   coalesce(done, false), "createdAt"
            """ + FROM + """
            (id text, "patientId" text, "memberId" text, "appointmentId" text, type text, title text, date date,
             time time, notes text, "repeat" text, done boolean, "createdAt" timestamptz)
            """;

    private static final String MEDICINES = """
            insert into medicine_schedules (id, patient_id, member_id, prescription_id, medicine, dosage, timing, times, days,
                                            start_date, end_date, instructions, active, created_at)
            select id, "patientId", "memberId", "prescriptionId", medicine, dosage, timing, times, coalesce(days, '{}'),
                   "startDate", "endDate", instructions, coalesce(active, true), "createdAt"
            """ + FROM + """
            (id text, "patientId" text, "memberId" text, "prescriptionId" text, medicine text, dosage text,
             timing text, times text[], days text[], "startDate" date, "endDate" date, instructions text,
             active boolean, "createdAt" timestamptz)
            """;

    private static final String DOSE_LOGS = """
            insert into dose_logs (medicine_id, date, time, status, at)
            select "medicineId", "date", "time", status, "at"
            """ + FROM + """
            ("medicineId" text, "date" date, "time" text, status text, "at" timestamptz, seq int)
            order by seq
            """;

    private static final String ACTIVITY = """
            insert into activity_log (id, at, actor_id, actor_name, actor_role, action, target, details, level)
            select id, "at", "actorId", "actorName", "actorRole", action, target, details, coalesce(level, 'info')
            """ + FROM + """
            (id text, "at" timestamptz, "actorId" text, "actorName" text, "actorRole" text, action text, target text,
             details text, level text)
            """;

    private static final String TICKETS = """
            insert into support_tickets (id, reference, user_id, name, email, category, subject, message, status, created_at,
                                         updated_at)
            select id, reference, "userId", name, email, category, subject, message, coalesce(status, 'open'), "createdAt",
                   "updatedAt"
            """ + FROM + """
            (id text, reference text, "userId" text, name text, email text, category text, subject text,
             message text, status text, "createdAt" timestamptz, "updatedAt" timestamptz)
            """;
}

package com.mediease.admin;

import com.mediease.activity.ActivityLog;
import com.mediease.activity.ActivityLog.Actor;
import com.mediease.activity.ActivityLog.Level;
import com.mediease.auth.AccountAdmin;
import com.mediease.availability.DoctorCalendars;
import com.mediease.common.api.L10n;
import com.mediease.common.db.DbJson;
import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import com.mediease.common.id.Ids;
import com.mediease.common.time.ClinicTime;
import com.mediease.notification.Notifications;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Doctors for the admin pages: the list, adding a doctor with a sign-in, editing any profile, and
 * approving or deactivating. Ratings, reviews and patients served are kept by the app, never
 * typed in.
 */
@Service
class DoctorAdminService {

    static final List<String> STATUSES = List.of("active", "pending", "inactive");
    static final List<String> SORTS = List.of("newest", "name", "rating", "experience", "fee", "appointments");
    static final int PAGE_SIZE = 10;

    private static final L10n ACCOUNT_SUSPENDED = L10n.of("Reactivate this doctor’s account first.",
            "पहले इस डॉक्टर का खाता फिर से चालू करें।");

    private static final Map<String, String> ORDER = Map.of(
            "newest", "d.joined_at desc, d.name",
            "name", "lower(regexp_replace(d.name, '^dr\\.?\\s*', '', 'i')), d.name",
            "rating", "d.rating desc, d.review_count desc, d.name",
            "experience", "d.experience_years desc, d.name",
            "fee", "d.fee, d.name",
            "appointments", "appointments desc, d.name");

    private static final String APPOINTMENTS = "(select count(*) from appointments a where a.doctor_id = d.id)";

    private static final String LIST = """
            select d.id, d.name, d.gender, d.specialization_id, s.name as specialization, d.sub_specialty, h.name as hospital_name,
                   h.city, d.registration_no, d.experience_years, d.fee, d.video_fee, d.modes, d.rating,
                   d.review_count, d.status, d.joined_at, d.featured, d.portrait, %s as appointments
              from doctors d
              join specializations s on s.id = d.specialization_id
              join hospitals h on h.id = d.hospital_id
            """.formatted(APPOINTMENTS);

    private static final String FULL = """
            select d.*, s.name as specialization, h.name as hospital_name, h.city as hospital_city, u.email,
                   u.phone, u.status as account_status, %s as appointments
              from doctors d
              join specializations s on s.id = d.specialization_id
              join hospitals h on h.id = d.hospital_id
              join users u on u.id = d.user_id
             where d.id = :id
            """.formatted(APPOINTMENTS);

    private final JdbcClient jdbc;
    private final DbJson json;
    private final DoctorCalendars calendars;
    private final AccountAdmin accounts;
    private final Notifications notifications;
    private final ActivityLog activity;
    private final Clock clock;

    DoctorAdminService(JdbcClient jdbc, DbJson json, DoctorCalendars calendars, AccountAdmin accounts,
                       Notifications notifications, ActivityLog activity, Clock clock) {
        this.jdbc = jdbc;
        this.json = json;
        this.calendars = calendars;
        this.accounts = accounts;
        this.notifications = notifications;
        this.activity = activity;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    AdminDoctorPage list(String status, String specializationId, String q, String sort, int page, int size) {
        Where where = new Where()
                .and("d.status = :status", "status", status)
                .and("d.specialization_id = :spec", "spec", specializationId)
                .search("concat_ws(' ', d.name, d.registration_no, d.sub_specialty, h.name, h.city, "
                        + "s.name ->> 'en', s.name ->> 'hi')", q);
        int total = jdbc.sql("""
                        select count(*) from doctors d
                          join specializations s on s.id = d.specialization_id
                          join hospitals h on h.id = d.hospital_id
                         where\s""" + where.sql())
                .params(where.params()).query(Integer.class).single();
        List<AdminDoctorPage.Item> items = jdbc.sql(LIST + " where " + where.sql() + " order by " + ORDER.get(sort)
                        + ", d.id limit :limit offset :offset")
                .params(where.params())
                .param("limit", size)
                .param("offset", Paging.offset(page, size))
                .query((rs, n) -> item(rs))
                .list();
        AdminDoctorPage.Statuses statuses = jdbc.sql("""
                        select count(*) as all_doctors, count(*) filter (where status = 'active') as active,
                               count(*) filter (where status = 'pending') as pending,
                               count(*) filter (where status = 'inactive') as inactive
                          from doctors
                        """)
                .query((rs, n) -> new AdminDoctorPage.Statuses(rs.getInt("all_doctors"), rs.getInt("active"),
                        rs.getInt("pending"), rs.getInt("inactive")))
                .single();
        return new AdminDoctorPage(items, Paging.page(page), size, total, statuses);
    }

    @Transactional(readOnly = true)
    AdminDoctor get(String id) {
        return find(id);
    }

    /**
     * Adds a doctor and their sign-in. The doctor is bookable at once when {@code publish} is set,
     * and otherwise waits for approval. Ratings start at 0, and education, experience, awards and
     * days off start empty, as in the app.
     */
    @Transactional
    AdminDoctor create(Actor actor, CreateDoctorRequest in) {
        Map<String, String> errors = new LinkedHashMap<>();
        DoctorForms.Checked form = DoctorForms.check(in.doctor(), errors);
        String email = DoctorForms.email(in.email(), errors);
        String phone = DoctorForms.phone(in.phone(), errors);
        if (form != null) {
            references(form, errors);
        }
        if (!errors.isEmpty()) {
            throw ApiException.invalidFields(errors);
        }
        String userId = accounts.createDoctor(form.name(), email, phone);
        String id = Ids.newId("doc");
        jdbc.sql("""
                        insert into doctors (id, user_id, name, gender, specialization_id, sub_specialty, qualifications,
                                             registration_no, experience_years, languages, hospital_id, fee, video_fee,
                                             modes, bio, expertise, services, schedule, slot_minutes, instant_booking,
                                             accepting_new_patients, status, joined_at, portrait, featured)
                        values (:id, :userId, :name, :gender, :specializationId, :subSpecialty, %s, :registrationNo,
                                :experienceYears, %s, :hospitalId, :fee, :videoFee, %s, %s, %s, %s, %s, :slotMinutes,
                                :instantBooking, :acceptingNewPatients, :status, :joinedAt, %s, :featured)
                        """.formatted(DbJson.textArray("qualifications"), DbJson.textArray("languages"),
                        DbJson.textArray("modes"), DbJson.jsonb("bio"), DbJson.textArray("expertise"),
                        DbJson.textArray("services"), DbJson.jsonb("schedule"), DbJson.jsonb("portrait")))
                .params(params(form))
                .param("id", id)
                .param("userId", userId)
                .param("status", in.publish() ? "active" : "pending")
                .param("joinedAt", ClinicTime.today(clock, ClinicTime.INDIA))
                .update();
        activity.record(actor, "doctor.created", form.name(),
                (in.publish() ? "Published" : "Waiting for approval") + " · invite link recorded in the outbox",
                Level.INFO);
        return find(id);
    }

    /** Replaces the profile. The doctor's status, ratings and days off are left as they are. */
    @Transactional
    AdminDoctor update(Actor actor, String id, UpdateDoctorRequest in) {
        AdminDoctor current = lock(id);
        if (in.version() != null && in.version() != current.version()) {
            throw new ApiException(ErrorCode.CONFLICT);
        }
        Map<String, String> errors = new LinkedHashMap<>();
        DoctorForms.Checked form = DoctorForms.check(in.doctor(), errors);
        if (form != null) {
            references(form, errors);
        }
        if (!errors.isEmpty()) {
            throw ApiException.invalidFields(errors);
        }
        jdbc.sql("""
                        update doctors
                           set name = :name, gender = :gender, specialization_id = :specializationId,
                               sub_specialty = :subSpecialty, qualifications = %s, registration_no = :registrationNo,
                               experience_years = :experienceYears, languages = %s, hospital_id = :hospitalId,
                               fee = :fee, video_fee = :videoFee, modes = %s, bio = %s, expertise = %s,
                               services = %s, schedule = %s, slot_minutes = :slotMinutes,
                               instant_booking = :instantBooking, accepting_new_patients = :acceptingNewPatients,
                               portrait = %s, featured = :featured, version = version + 1
                         where id = :id
                        """.formatted(DbJson.textArray("qualifications"), DbJson.textArray("languages"),
                        DbJson.textArray("modes"), DbJson.jsonb("bio"), DbJson.textArray("expertise"),
                        DbJson.textArray("services"), DbJson.jsonb("schedule"), DbJson.jsonb("portrait")))
                .params(params(form))
                .param("id", id)
                .update();
        if (!form.name().equals(current.name())) {
            jdbc.sql("update users set name = :name, version = version + 1 where id = :id")
                    .param("name", form.name()).param("id", current.userId()).update();
        }
        activity.record(actor, "doctor.updated", form.name(), "Profile", Level.INFO);
        return find(id);
    }

    /**
     * Approves (active), deactivates (inactive) or sends a doctor back to waiting (pending), and
     * tells the doctor. Bookings already made stay as they are. The same status again changes nothing.
     */
    @Transactional
    AdminDoctor setStatus(Actor actor, String id, String status) {
        if (!STATUSES.contains(status)) {
            throw ApiException.invalidFields(Map.of("status", "Choose active, pending or inactive."));
        }
        AdminDoctor doctor = lock(id);
        if (!"active".equals(status)) {
            // Chosen while the account is suspended, this status stays after it is reactivated.
            jdbc.sql("update doctors set active_before_suspension = false where id = :id and active_before_suspension")
                    .param("id", id).update();
        }
        if (doctor.status().equals(status)) {
            return doctor;
        }
        if ("active".equals(status) && !"active".equals(doctor.accountStatus())) {
            throw new ApiException(ErrorCode.NOT_ACTIVE, ACCOUNT_SUSPENDED);
        }
        jdbc.sql("update doctors set status = :status, version = version + 1 where id = :id")
                .param("status", status).param("id", id).update();
        boolean active = "active".equals(status);
        notifications.push(doctor.userId(), Notifications.Type.ACCOUNT,
                active ? L10n.of("Your profile is verified", "आपकी प्रोफ़ाइल सत्यापित हो गई")
                        : L10n.of("Your profile status changed", "आपकी प्रोफ़ाइल की स्थिति बदली"),
                active ? L10n.of("Patients can now find and book you.", "अब मरीज़ आपको ढूँढकर बुक कर सकते हैं।")
                        : L10n.of("An admin set your profile to “" + status + "”.",
                        "एडमिन ने आपकी प्रोफ़ाइल “" + status + "” कर दी।"),
                "/doctor/profile");
        activity.record(actor, switch (status) {
                    case "active" -> "doctor.approved";
                    case "inactive" -> "doctor.deactivated";
                    default -> "doctor.pending";
                }, doctor.name(), doctor.status() + " → " + status,
                "inactive".equals(status) ? Level.WARNING : Level.INFO);
        return find(id);
    }

    /** The specialization and hospital must exist. */
    private void references(DoctorForms.Checked form, Map<String, String> errors) {
        boolean specialization = jdbc.sql("select exists (select 1 from specializations where id = :id)")
                .param("id", form.specializationId()).query(Boolean.class).single();
        if (!specialization) {
            errors.put("specializationId", "Choose a specialization.");
        }
        boolean hospital = jdbc.sql("select exists (select 1 from hospitals where id = :id)")
                .param("id", form.hospitalId()).query(Boolean.class).single();
        if (!hospital) {
            errors.put("hospitalId", "Choose a hospital or clinic.");
        }
    }

    private Map<String, Object> params(DoctorForms.Checked f) {
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("name", f.name());
        p.put("gender", f.gender());
        p.put("specializationId", f.specializationId());
        p.put("subSpecialty", f.subSpecialty());
        p.put("qualifications", json.write(f.qualifications()));
        p.put("registrationNo", f.registrationNo());
        p.put("experienceYears", f.experienceYears());
        p.put("languages", json.write(f.languages()));
        p.put("hospitalId", f.hospitalId());
        p.put("fee", f.fee());
        p.put("videoFee", f.videoFee());
        p.put("modes", json.write(f.modes()));
        p.put("bio", json.write(f.bio()));
        p.put("expertise", json.write(f.expertise()));
        p.put("services", json.write(f.services()));
        p.put("schedule", json.write(f.schedule()));
        p.put("slotMinutes", f.slotMinutes());
        p.put("instantBooking", f.instantBooking());
        p.put("acceptingNewPatients", f.acceptingNewPatients());
        p.put("portrait", json.write(f.portrait()));
        p.put("featured", f.featured());
        return p;
    }

    private AdminDoctor lock(String id) {
        jdbc.sql("select id from doctors where id = :id for update").param("id", id).query(String.class)
                .optional().orElseThrow(DoctorAdminService::notFound);
        return find(id);
    }

    private AdminDoctor find(String id) {
        return jdbc.sql(FULL).param("id", id).query((rs, n) -> full(rs)).optional()
                .orElseThrow(DoctorAdminService::notFound);
    }

    static ApiException notFound() {
        return ApiException.notFound("Doctor not found.", "डॉक्टर नहीं मिले।");
    }

    private AdminDoctorPage.Item item(ResultSet rs) throws SQLException {
        return new AdminDoctorPage.Item(rs.getString("id"), rs.getString("name"), rs.getString("gender"),
                rs.getString("specialization_id"), json.read(rs.getString("specialization"), L10n.class),
                rs.getString("sub_specialty"), rs.getString("hospital_name"), rs.getString("city"), rs.getString("registration_no"),
                rs.getInt("experience_years"), rs.getInt("fee"), integer(rs, "video_fee"), DbJson.strings(rs, "modes"),
                rs.getDouble("rating"), rs.getInt("review_count"), rs.getString("status"),
                rs.getObject("joined_at", java.time.LocalDate.class), rs.getBoolean("featured"),
                json.read(rs.getString("portrait"), DoctorPortrait.class), rs.getInt("appointments"));
    }

    private AdminDoctor full(ResultSet rs) throws SQLException {
        return new AdminDoctor(rs.getString("id"), rs.getString("user_id"), rs.getString("name"),
                rs.getString("email"), rs.getString("phone"), rs.getString("account_status"), rs.getString("gender"),
                rs.getString("specialization_id"), json.read(rs.getString("specialization"), L10n.class),
                rs.getString("hospital_id"), rs.getString("hospital_name"), rs.getString("hospital_city"),
                rs.getString("sub_specialty"), DbJson.strings(rs, "qualifications"), rs.getString("registration_no"),
                rs.getInt("experience_years"), DbJson.strings(rs, "languages"), rs.getInt("fee"),
                integer(rs, "video_fee"), DbJson.strings(rs, "modes"), rs.getDouble("rating"),
                rs.getInt("review_count"), rs.getInt("patients_served"), json.read(rs.getString("bio"), L10n.class),
                DbJson.strings(rs, "expertise"), DbJson.strings(rs, "services"),
                calendars.schedule(rs.getString("schedule")), rs.getInt("slot_minutes"),
                rs.getBoolean("instant_booking"), rs.getBoolean("accepting_new_patients"), rs.getBoolean("featured"),
                rs.getString("status"), rs.getObject("joined_at", java.time.LocalDate.class),
                json.read(rs.getString("portrait"), DoctorPortrait.class), rs.getInt("appointments"),
                rs.getLong("version"));
    }

    private static Integer integer(ResultSet rs, String column) throws SQLException {
        int value = rs.getInt(column);
        return rs.wasNull() ? null : value;
    }
}

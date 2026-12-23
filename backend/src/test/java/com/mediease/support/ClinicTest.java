package com.mediease.support;

import com.mediease.common.id.Ids;
import com.mediease.common.time.ClinicTime;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import tools.jackson.databind.json.JsonMapper;

/**
 * Base for tests that book visits: each test makes its own patients and doctors (open all day,
 * every day, 30-minute slots, at h1) so the DEMO DATA stays as other tests expect, and the
 * doctors are retired after each test so the public catalogue keeps its counts.
 */
public abstract class ClinicTest extends IntegrationTest {

    private static final String ALL_DAY = "{\"mon\":[{\"start\":\"00:00\",\"end\":\"24:00\"}],"
            + "\"tue\":[{\"start\":\"00:00\",\"end\":\"24:00\"}],\"wed\":[{\"start\":\"00:00\",\"end\":\"24:00\"}],"
            + "\"thu\":[{\"start\":\"00:00\",\"end\":\"24:00\"}],\"fri\":[{\"start\":\"00:00\",\"end\":\"24:00\"}],"
            + "\"sat\":[{\"start\":\"00:00\",\"end\":\"24:00\"}],\"sun\":[{\"start\":\"00:00\",\"end\":\"24:00\"}]}";

    @Autowired
    protected JsonMapper jsonMapper;

    /** A test account: the patient or doctor id, its user id, name and an access token. */
    protected record Person(String id, String userId, String name, String token) {
    }

    @AfterEach
    void retireTestDoctors() {
        jdbc.sql("update doctors set status = 'inactive' where id like 'dt-%' and status = 'active'").update();
    }

    protected static LocalDate today() {
        return LocalDate.now(ClinicTime.INDIA);
    }

    protected Person patient(String name) {
        String id = Ids.newId("pt");
        String userId = "u-" + id;
        jdbc.sql("""
                        insert into users (id, role, name, email, password_hash, status, onboarded, created_at)
                        values (:id, 'patient', :name, :email, 'not-a-password-hash', 'active', true, now())
                        """)
                .param("id", userId).param("name", name).param("email", id + "@example.test").update();
        jdbc.sql("insert into patients (id, user_id, name, created_at) values (:id, :user, :name, now())")
                .param("id", id).param("user", userId).param("name", name).update();
        return new Person(id, userId, name, token(userId, "patient"));
    }

    /** An active doctor at h1, open all day every day with 30-minute slots, fee ₹500 (video ₹400). */
    protected Person doctor(boolean instantBooking) {
        String id = Ids.newId("dt");
        String userId = "u-" + id;
        String name = "Dr Test " + id.substring(3, 9);
        jdbc.sql("""
                        insert into users (id, role, name, email, password_hash, status, onboarded, created_at)
                        values (:id, 'doctor', :name, :email, 'not-a-password-hash', 'active', true, now())
                        """)
                .param("id", userId).param("name", name).param("email", id + "@example.test").update();
        jdbc.sql("""
                        insert into doctors (id, user_id, name, gender, specialization_id, hospital_id, fee, video_fee, modes,
                                             bio, schedule, slot_minutes, instant_booking, status, joined_at, portrait)
                        select :id, :user, :name, 'female', 'general-physician', 'h1', 500, 400, array['in-person', 'video'],
                               d.bio, cast(:schedule as jsonb), 30, :instant, 'active', current_date, d.portrait
                          from doctors d where d.id = 'd1'
                        """)
                .param("id", id).param("user", userId).param("name", name)
                .param("schedule", ALL_DAY).param("instant", instantBooking).update();
        return new Person(id, userId, name, token(userId, "doctor"));
    }

    protected String familyMember(Person patient, String name) {
        String id = Ids.newId("f");
        jdbc.sql("insert into family_members (id, owner_id, name, relation, created_at) values (:id, :owner, :name, 'child', now())")
                .param("id", id).param("owner", patient.id()).param("name", name).update();
        return id;
    }

    /**
     * An in-person visit at h1 written straight to the database (₹500 + ₹49, booked now, no
     * reminder), for times the API would not accept.
     */
    protected String insertAppointment(Person patient, Person doctor, Instant start, String status, String paymentStatus) {
        Instant startsAt = start.truncatedTo(ChronoUnit.MINUTES);
        ZonedDateTime local = startsAt.atZone(ClinicTime.INDIA);
        String id = Ids.newId("a");
        jdbc.sql("""
                        insert into appointments (id, code, patient_id, patient_name, doctor_id, hospital_id, date, time,
                                                  duration_min, starts_at, ends_at, mode, status, reason, fee, platform_fee,
                                                  discount, total, payment_status, created_at, updated_at)
                        values (:id, :code, :patient, :name, :doctor, 'h1', :date, :time, 30, :startsAt, :endsAt,
                                'in-person', :status, 'Check-up', 500, 49, 0, 549, :payment, now(), now())
                        """)
                .param("id", id).param("code", Ids.appointmentCode()).param("patient", patient.id())
                .param("name", patient.name()).param("doctor", doctor.id()).param("date", local.toLocalDate())
                .param("time", local.toLocalTime()).param("startsAt", Timestamp.from(startsAt))
                .param("endsAt", Timestamp.from(startsAt.plus(Duration.ofMinutes(30)))).param("status", status)
                .param("payment", paymentStatus).update();
        return id;
    }

    /** Pretends the appointment was booked at {@code at}. */
    protected void bookedAt(String appointmentId, Instant at) {
        jdbc.sql("update appointments set created_at = :at where id = :id")
                .param("at", Timestamp.from(at)).param("id", appointmentId).update();
    }

    protected static Map<String, Object> booking(Person doctor, LocalDate date, String time, String mode, String method) {
        Map<String, Object> body = new HashMap<>();
        body.put("doctorId", doctor.id());
        body.put("date", date.toString());
        body.put("time", time);
        body.put("mode", mode);
        body.put("reason", "Fever and a cough for three days");
        body.put("method", method);
        return body;
    }

    /** Books through the API and returns the appointment. */
    protected Map<String, Object> book(Person patient, Map<String, Object> body) throws Exception {
        return read(postAs(patient.token(), "/api/patient/appointments", body).andReturn());
    }

    protected ResultActions postAs(String token, String url, Map<String, ?> body) throws Exception {
        MockHttpServletRequestBuilder request = MockMvcRequestBuilders.post(url)
                .header(HttpHeaders.AUTHORIZATION, bearer(token));
        if (body != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(jsonMapper.writeValueAsString(body));
        }
        return mvc.perform(request);
    }

    protected ResultActions getAs(String token, String url) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.get(url).header(HttpHeaders.AUTHORIZATION, bearer(token)));
    }

    @SuppressWarnings("unchecked")
    protected Map<String, Object> read(MvcResult result) throws Exception {
        return jsonMapper.readValue(result.getResponse().getContentAsString(StandardCharsets.UTF_8), Map.class);
    }

    protected List<Map<String, Object>> notifications(Person person) {
        return jdbc.sql("""
                        select type, title ->> 'en' as title, body ->> 'en' as body, body ->> 'hi' as body_hi, link, priority
                          from notifications where user_id = :user order by created_at, id
                        """)
                .param("user", person.userId()).query().listOfRows();
    }

    protected List<Map<String, Object>> events(String appointmentId) {
        return jdbc.sql("select type, actor, note from appointment_events where appointment_id = :id order by at, id")
                .param("id", appointmentId).query().listOfRows();
    }

    protected List<Map<String, Object>> activity(String target) {
        return jdbc.sql("select action, actor_id, details from activity_log where target = :target")
                .param("target", target).query().listOfRows();
    }

    protected Map<String, Object> row(String appointmentId) {
        return jdbc.sql("select status, cancelled_by, cancel_reason, payment_status, code from appointments where id = :id")
                .param("id", appointmentId).query().singleRow();
    }
}

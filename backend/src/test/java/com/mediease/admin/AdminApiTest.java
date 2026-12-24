package com.mediease.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.lessThanOrEqualTo;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.mediease.common.id.Ids;
import com.mediease.common.time.ClinicTime;
import com.mediease.support.ClinicTest;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/**
 * The admin API (phase B10). Each test signs in as its own admin and makes its own rows; doctors
 * the admin adds are retired afterwards so the public catalogue keeps its counts.
 */
class AdminApiTest extends ClinicTest {

    /** The admin's user id and access token. */
    private record Admin(String userId, String token) {
    }

    private Admin admin;

    @BeforeEach
    void signInAsAdmin() {
        String userId = Ids.newId("u");
        jdbc.sql("""
                        insert into users (id, role, name, email, password_hash, status, onboarded, created_at)
                        values (:id, 'admin', 'Test Admin', :email, 'not-a-password-hash', 'active', true, now())
                        """)
                .param("id", userId).param("email", userId + "@example.test").update();
        admin = new Admin(userId, token(userId, "admin"));
    }

    @AfterEach
    void retireAddedDoctors() {
        jdbc.sql("update doctors set status = 'inactive' where id like 'doc-%' and status <> 'inactive'").update();
    }

    // ---------------------------------------------------------------------------------------- access

    @Test
    void onlyAdminsGetIn() throws Exception {
        mvc.perform(MockMvcRequestBuilders.get("/api/admin/stats")).andExpect(status().isUnauthorized());
        getAs(patient("Not An Admin").token(), "/api/admin/stats")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("forbidden"));
        getAs(doctor(false).token(), "/api/admin/users").andExpect(status().isForbidden());
        getAs(admin.token(), "/api/admin/stats").andExpect(status().isOk());
    }

    // ----------------------------------------------------------------------------------------- stats

    @Test
    void theDashboardAddsUpLikeTheDatabase() throws Exception {
        Map<String, Object> stats = read(getAs(admin.token(), "/api/admin/stats")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days", hasSize(StatsService.DAYS)))
                .andExpect(jsonPath("$.days[29].date").value(today().toString()))
                .andExpect(jsonPath("$.revenueByWeek", hasSize(StatsService.REVENUE_WEEKS)))
                .andExpect(jsonPath("$.signupsByWeek", hasSize(StatsService.SIGNUP_WEEKS)))
                .andExpect(jsonPath("$.recentActivity.length()", lessThanOrEqualTo(StatsService.RECENT_ACTIVITY)))
                .andReturn());
        @SuppressWarnings("unchecked")
        Map<String, Object> totals = (Map<String, Object>) stats.get("totals");
        assertThat(totals.get("patients")).isEqualTo(count("select count(*) from patients"));
        assertThat(totals.get("doctors")).isEqualTo(count("select count(*) from doctors where status = 'active'"));
        assertThat(totals.get("pendingDoctors")).isEqualTo(count("select count(*) from doctors where status = 'pending'"));
    }

    @Test
    void aWaitingDoctorIsOnTheDashboardWithTheirPortrait() throws Exception {
        Person doctor = doctor(false);
        jdbc.sql("update doctors set status = 'pending', qualifications = array['MBBS', 'MD'] where id = :id")
                .param("id", doctor.id()).update();
        String entry = "$.pendingDoctors[?(@.id == '" + doctor.id() + "')]";
        getAs(admin.token(), "/api/admin/stats")
                .andExpect(status().isOk())
                .andExpect(jsonPath(entry + ".gender").value("female"))
                .andExpect(jsonPath(entry + ".hospitalCity").isNotEmpty())
                .andExpect(jsonPath(entry + ".qualifications[0]").value("MBBS"))
                .andExpect(jsonPath(entry + ".portrait.skin").isNotEmpty());
    }

    // -------------------------------------------------------------------------------------- activity

    @Test
    void theActivityLogIsSearchableExportableAndAppendOnly() throws Exception {
        Person patient = patient("Ira Activity " + tag());
        postAs(admin.token(), "/api/admin/users/" + patient.userId() + "/password-reset", null)
                .andExpect(status().isAccepted());

        query("/api/admin/activity", "q", patient.name())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].action").value("user.password-reset"))
                .andExpect(jsonPath("$.items[0].actorId").value(admin.userId()))
                .andExpect(jsonPath("$.items[0].level").value("warning"))
                .andExpect(jsonPath("$.levels.warning").value(1));
        getAs(admin.token(), "/api/admin/activity?level=loud").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.level").exists());

        MvcResult csv = query("/api/admin/activity/export", "q", patient.name())
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_TYPE, startsWith("text/csv")))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, containsString("mediease-activity-")))
                .andReturn();
        assertThat(text(csv)).startsWith("﻿").contains("user.password-reset").contains("\r\n");
        assertThat(jdbc.sql("select count(*) from activity_log where actor_id = :id and action = 'report.exported'")
                .param("id", admin.userId()).query(Integer.class).single()).isEqualTo(1);

        mvc.perform(MockMvcRequestBuilders.delete("/api/admin/activity").header(HttpHeaders.AUTHORIZATION, bearer(admin.token())))
                .andExpect(status().isMethodNotAllowed());
        assertThatThrownBy(() -> jdbc.sql("update activity_log set details = 'edited' where target = :target")
                .param("target", patient.name()).update())
                .isInstanceOf(DataAccessException.class).hasMessageContaining("append-only");
        assertThatThrownBy(() -> jdbc.sql("delete from activity_log where target = :target")
                .param("target", patient.name()).update())
                .isInstanceOf(DataAccessException.class).hasMessageContaining("append-only");
    }

    // ----------------------------------------------------------------------------------------- users

    @Test
    void anAdminSuspendsAndReactivatesAnAccount() throws Exception {
        Person patient = patient("Usha Suspend " + tag());
        query("/api/admin/users", "role", "patient", "q", patient.name())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].id").value(patient.userId()))
                .andExpect(jsonPath("$.items[0].patientId").value(patient.id()));
        getAs(admin.token(), "/api/admin/users?role=nurse").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.role").exists());

        patch("/api/admin/users/" + patient.userId() + "/status", Map.of("status", "suspended"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("suspended"));
        assertThat(patientStatus(patient)).isEqualTo("inactive");
        getAs(patient.token(), "/api/patient/appointments").andExpect(status().is4xxClientError());
        postAs(admin.token(), "/api/admin/users/" + patient.userId() + "/password-reset", null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("not-active"));

        patch("/api/admin/users/" + patient.userId() + "/status", Map.of("status", "active"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("active"));
        assertThat(patientStatus(patient)).isEqualTo("active");
        assertThat(activity(patient.name())).extracting(r -> r.get("action"))
                .containsExactlyInAnyOrder("user.suspended", "user.reactivated");

        patch("/api/admin/users/" + admin.userId() + "/status", Map.of("status", "suspended"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("self"));
        patch("/api/admin/users/" + patient.userId() + "/status", Map.of("status", "banned"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.status").exists());
        patch("/api/admin/users/u-nobody/status", Map.of("status", "active")).andExpect(status().isNotFound());
    }

    @Test
    void deactivatingAPatientSuspendsTheirAccount() throws Exception {
        Person patient = patient("Pia Patient " + tag());
        // With no filters, and with filters but no search (the clause joins the rest of the query).
        query("/api/admin/patients")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items").isNotEmpty())
                .andExpect(jsonPath("$.statuses.all").isNumber());
        query("/api/admin/patients", "status", "active", "city", "Pune").andExpect(status().isOk());
        query("/api/admin/patients", "q", patient.name())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].id").value(patient.id()));
        getAs(admin.token(), "/api/admin/patients/" + patient.id())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.profile.id").value(patient.id()))
                .andExpect(jsonPath("$.accountStatus").value("active"))
                .andExpect(jsonPath("$.visits.all").value(0));

        patch("/api/admin/patients/" + patient.id() + "/status", Map.of("status", "inactive"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accountStatus").value("suspended"));
        assertThat(userStatus(patient.userId())).isEqualTo("suspended");
        patch("/api/admin/patients/" + patient.id() + "/status", Map.of("status", "active"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accountStatus").value("active"));
        assertThat(userStatus(patient.userId())).isEqualTo("active");
        getAs(admin.token(), "/api/admin/patients/pt-nobody").andExpect(status().isNotFound());
    }

    // --------------------------------------------------------------------------------------- doctors

    @Test
    void anAddedDoctorWaitsForApprovalWithAnInvite() throws Exception {
        String t = tag();
        String email = "kavya." + t + "@Example.TEST";
        Map<String, Object> doctor = form("kavya rao", "mci-" + t);
        doctor.put("subSpecialty", "Sleep medicine");
        Map<String, Object> created = read(postAs(admin.token(), "/api/admin/doctors",
                Map.of("doctor", doctor, "email", email, "publish", false))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Dr. kavya rao"))
                .andExpect(jsonPath("$.status").value("pending"))
                .andExpect(jsonPath("$.email").value(email.toLowerCase()))
                .andExpect(jsonPath("$.accountStatus").value("active"))
                .andExpect(jsonPath("$.registrationNo").value("MCI-" + t.toUpperCase()))
                .andExpect(jsonPath("$.videoFee").value(500))
                .andExpect(jsonPath("$.schedule.mon[0].start").value("09:00"))
                .andExpect(jsonPath("$.appointments").value(0))
                .andReturn());
        String id = created.get("id").toString();
        String userId = created.get("userId").toString();
        assertThat(id).startsWith("doc-");
        assertThat(jdbc.sql("select role from users where id = :id").param("id", userId).query(String.class).single())
                .isEqualTo("doctor");
        assertThat(activity("Dr. kavya rao")).extracting(r -> r.get("action")).contains("doctor.created");
        query("/api/admin/outbox", "kind", "doctor-invite", "size", "50")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[*].kind", everyItem(is("doctor-invite"))))
                .andExpect(jsonPath("$.items[*].to", hasItem(email.toLowerCase())));

        postAs(admin.token(), "/api/admin/doctors",
                Map.of("doctor", form("Kavya Rao Two", "mci-2" + t), "email", email.toUpperCase(), "publish", false))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("email-taken"));
        getAs(admin.token(), "/api/admin/doctors?status=pending&q=MCI-" + t)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].id").value(id))
                .andExpect(jsonPath("$.items[0].subSpecialty").value("Sleep medicine"));

        // A suspended account cannot be approved until it is reactivated.
        patch("/api/admin/users/" + userId + "/status", Map.of("status", "suspended")).andExpect(status().isOk());
        assertThat(doctorStatus(id)).isEqualTo("pending");
        patch("/api/admin/doctors/" + id + "/status", Map.of("status", "active"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("not-active"));
        patch("/api/admin/users/" + userId + "/status", Map.of("status", "active")).andExpect(status().isOk());

        patch("/api/admin/doctors/" + id + "/status", Map.of("status", "active"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("active"));
        assertThat(jdbc.sql("select title ->> 'en' from notifications where user_id = :id and link = '/doctor/profile'")
                .param("id", userId).query(String.class).list()).containsExactly("Your profile is verified");
        patch("/api/admin/doctors/" + id + "/status", Map.of("status", "inactive"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("inactive"));
        assertThat(activity("Dr. kavya rao")).extracting(r -> r.get("action"))
                .contains("doctor.approved", "doctor.deactivated");
    }

    @Test
    void reactivatingAnAccountBringsBackOnlyADoctorTheSuspensionTookOff() throws Exception {
        String t = tag();
        Map<String, Object> created = read(postAs(admin.token(), "/api/admin/doctors",
                Map.of("doctor", form("Isha Menon", "mci-" + t), "email", "isha." + t + "@example.test", "publish", true))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("active"))
                .andReturn());
        String id = created.get("id").toString();
        String account = "/api/admin/users/" + created.get("userId") + "/status";
        String profile = "/api/admin/doctors/" + id + "/status";

        // Suspending takes an active doctor off the site; reactivating brings them back.
        patch(account, Map.of("status", "suspended")).andExpect(status().isOk());
        assertThat(doctorStatus(id)).isEqualTo("inactive");
        patch(account, Map.of("status", "active")).andExpect(status().isOk());
        assertThat(doctorStatus(id)).isEqualTo("active");

        // A doctor the admin deactivated stays inactive through a suspension.
        patch(profile, Map.of("status", "inactive")).andExpect(status().isOk());
        patch(account, Map.of("status", "suspended")).andExpect(status().isOk());
        patch(account, Map.of("status", "active")).andExpect(status().isOk());
        assertThat(doctorStatus(id)).isEqualTo("inactive");

        // A status the admin chose while the account was suspended stands after reactivation:
        // inactive (the status it already had then) ...
        patch(profile, Map.of("status", "active")).andExpect(status().isOk());
        patch(account, Map.of("status", "suspended")).andExpect(status().isOk());
        patch(profile, Map.of("status", "inactive")).andExpect(status().isOk());
        patch(account, Map.of("status", "active")).andExpect(status().isOk());
        assertThat(doctorStatus(id)).isEqualTo("inactive");

        // ... or pending.
        patch(profile, Map.of("status", "active")).andExpect(status().isOk());
        patch(account, Map.of("status", "suspended")).andExpect(status().isOk());
        patch(profile, Map.of("status", "pending")).andExpect(status().isOk());
        patch(account, Map.of("status", "active")).andExpect(status().isOk());
        assertThat(doctorStatus(id)).isEqualTo("pending");

        // And a later suspension still works as before.
        patch(profile, Map.of("status", "active")).andExpect(status().isOk());
        patch(account, Map.of("status", "suspended")).andExpect(status().isOk());
        patch(account, Map.of("status", "active")).andExpect(status().isOk());
        assertThat(doctorStatus(id)).isEqualTo("active");
    }

    @Test
    void aDoctorProfileIsCheckedAndEditedWithItsVersion() throws Exception {
        Map<String, Object> bad = form("Ab", "x");
        bad.put("fee", 50);
        bad.put("modes", List.of("in-person", "phone"));
        bad.put("schedule", Map.of());
        bad.put("portrait", Map.of("skin", 9, "hair", "mohawk", "hairColor", "black", "facialHair", "none", "bg", "teal"));
        postAs(admin.token(), "/api/admin/doctors", Map.of("doctor", bad, "email", "not-an-email", "publish", false))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.name").exists())
                .andExpect(jsonPath("$.error.fields.registrationNo").exists())
                .andExpect(jsonPath("$.error.fields.fee").exists())
                .andExpect(jsonPath("$.error.fields.modes").exists())
                .andExpect(jsonPath("$.error.fields.schedule").exists())
                .andExpect(jsonPath("$.error.fields['portrait.skin']").exists())
                .andExpect(jsonPath("$.error.fields['portrait.hair']").exists())
                .andExpect(jsonPath("$.error.fields.email").exists());

        String t = tag();
        Map<String, Object> doctor = read(postAs(admin.token(), "/api/admin/doctors",
                Map.of("doctor", form("Dr Meera Iyer", "kmc-" + t), "email", "meera." + t + "@example.test", "publish", false))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Dr. Meera Iyer"))
                .andReturn());
        String id = doctor.get("id").toString();
        long version = ((Number) doctor.get("version")).longValue();

        Map<String, Object> edited = form("Meera Iyer Rao", "kmc-" + t);
        edited.put("fee", 750);
        put("/api/admin/doctors/" + id, Map.of("doctor", edited, "version", version + 5))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("conflict"));
        put("/api/admin/doctors/" + id, Map.of("doctor", edited, "version", version))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fee").value(750))
                .andExpect(jsonPath("$.name").value("Dr. Meera Iyer Rao"))
                .andExpect(jsonPath("$.version").value(version + 1));
        assertThat(jdbc.sql("select name from users where id = :id").param("id", doctor.get("userId"))
                .query(String.class).single()).isEqualTo("Dr. Meera Iyer Rao");
        getAs(admin.token(), "/api/admin/doctors/doc-nobody").andExpect(status().isNotFound());
        getAs(admin.token(), "/api/admin/doctors?sort=height").andExpect(status().isBadRequest());
    }

    // ------------------------------------------------------------------------------- specializations

    @Test
    void specializationsGetFreeIdsAndUniqueNames() throws Exception {
        String t = tag();
        Map<String, Object> body = specialization("Sleep Medicine " + t);
        String id = read(postAs(admin.token(), "/api/admin/specializations", body)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value("sleep-medicine-" + t))
                .andExpect(jsonPath("$.active").value(false))
                .andExpect(jsonPath("$.specialist.en").value("Sleep Medicine " + t))
                .andExpect(jsonPath("$.doctors").value(0))
                .andReturn()).get("id").toString();
        postAs(admin.token(), "/api/admin/specializations", specialization("Sleep-Medicine " + t))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value("sleep-medicine-" + t + "-2"));
        postAs(admin.token(), "/api/admin/specializations", specialization("SLEEP MEDICINE " + t))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.nameEn").value("Another specialization already has this name."));
        Map<String, Object> badIcon = specialization("Odd One " + t);
        badIcon.put("icon", "rocket");
        postAs(admin.token(), "/api/admin/specializations", badIcon)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.icon").exists());

        Map<String, Object> update = specialization("Sleep Medicine " + t);
        update.put("descEn", "Snoring, insomnia and other sleep troubles.");
        update.put("version", 7);
        put("/api/admin/specializations/" + id, update).andExpect(status().isConflict());
        update.put("version", 0);
        put("/api/admin/specializations/" + id, update)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.description.en").value("Snoring, insomnia and other sleep troubles."))
                .andExpect(jsonPath("$.active").value(false));
        getAs(admin.token(), "/api/admin/specializations")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == '" + id + "')]", hasSize(1)));
    }

    // ---------------------------------------------------------------------- appointments and payments

    @Test
    void anAdminCancelsAPaidVisitAndThePaymentIsRefunded() throws Exception {
        Person patient = patient("=Calc Test " + tag());
        Person doctor = doctor(false);
        String id = insertAppointment(patient, doctor, Instant.now().plus(Duration.ofDays(2)), "confirmed", "paid");
        String code = row(id).get("code").toString();
        String txn = payment(id, patient, doctor);

        getAs(admin.token(), "/api/admin/appointments?q=" + code)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].id").value(id));
        getAs(admin.token(), "/api/admin/appointments/" + id)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("confirmed"));
        MvcResult csv = getAs(admin.token(), "/api/admin/appointments/export?q=" + code)
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, containsString("mediease-appointments-")))
                .andReturn();
        String file = text(csv);
        assertThat(file).startsWith("﻿Code,Date,Time,Patient,Doctor").contains("'=Calc Test").contains(code);
        assertThat(file.split("\r\n")).hasSize(2);

        getAs(admin.token(), "/api/admin/payments?q=" + txn)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].appointmentCode").value(code))
                .andExpect(jsonPath("$.items[0].status").value("success"))
                .andExpect(jsonPath("$.items[0].simulated").value(true))
                .andExpect(jsonPath("$.totals.collected").value(549))
                .andExpect(jsonPath("$.totals.platformFees").value(49));

        postAs(admin.token(), "/api/admin/appointments/" + id + "/cancel", Map.of("reason", "  Doctor on leave  "))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.refund").value(549))
                .andExpect(jsonPath("$.appointment.status").value("cancelled"));
        assertThat(row(id)).containsEntry("cancelled_by", "admin").containsEntry("cancel_reason", "Doctor on leave")
                .containsEntry("payment_status", "refunded");
        assertThat(notifications(doctor)).extracting(n -> n.get("title")).contains("An admin changed an appointment");
        postAs(admin.token(), "/api/admin/appointments/" + id + "/cancel", Map.of("reason", "Again"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("not-active"));

        getAs(admin.token(), "/api/admin/payments?status=refunded&q=" + txn)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].refundAmount").value(549))
                .andExpect(jsonPath("$.totals.collected").value(0))
                .andExpect(jsonPath("$.totals.refunded").value(549));
        getAs(admin.token(), "/api/admin/payments?from=" + today().plusDays(1) + "&q=" + txn)
                .andExpect(jsonPath("$.total").value(0));
        getAs(admin.token(), "/api/admin/payments?from=" + today() + "&to=" + today() + "&q=" + txn)
                .andExpect(jsonPath("$.total").value(1));
        getAs(admin.token(), "/api/admin/payments?method=cash").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.method").exists());
        assertThat(text(getAs(admin.token(), "/api/admin/payments/export?q=" + txn).andExpect(status().isOk())
                .andReturn())).contains(txn).contains(",refunded,");
    }

    @Test
    void anAdminMovesAnAppointmentThroughItsStatuses() throws Exception {
        Person patient = patient("Sam Status " + tag());
        Person doctor = doctor(false);
        String id = insertAppointment(patient, doctor, Instant.now().plus(Duration.ofDays(3)), "pending", "pay-later");

        patch("/api/admin/appointments/" + id + "/status", Map.of("status", "confirmed"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("confirmed"));
        patch("/api/admin/appointments/" + id + "/status", Map.of("status", "paused"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.status").exists());
        patch("/api/admin/appointments/" + id + "/status", Map.of("status", "cancelled", "reason", "Clinic closed"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("cancelled"));
        assertThat(row(id)).containsEntry("cancel_reason", "Clinic closed");

        String other = insertAppointment(patient, doctor, Instant.now().plus(Duration.ofDays(4)), "pending", "pay-later");
        patch("/api/admin/appointments/" + other + "/status", Map.of("status", "rejected"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("rejected"));
        getAs(admin.token(), "/api/admin/appointments?status=rejected&doctor=" + doctor.id())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].id").value(other));
        getAs(admin.token(), "/api/admin/appointments/a-nobody").andExpect(status().isNotFound());
    }

    // --------------------------------------------------------------------------------------- reports

    @Test
    void reportsCoverEveryDayAndGroupByDoctor() throws Exception {
        Person patient = patient("Rita Report " + tag());
        Person doctor = doctor(false);
        LocalDate day = today().minusDays(40);
        insertAppointment(patient, doctor, day.atTime(LocalTime.of(10, 0)).atZone(ClinicTime.INDIA).toInstant(),
                "completed", "paid");
        insertAppointment(patient, doctor, day.atTime(LocalTime.of(11, 0)).atZone(ClinicTime.INDIA).toInstant(),
                "no-show", "pay-later");

        LocalDate from = LocalDate.of(2026, 1, 1);
        getAs(admin.token(), "/api/admin/reports?from=" + from + "&to=" + from.plusDays(30))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.group").value("day"))
                .andExpect(jsonPath("$.days").value(31))
                .andExpect(jsonPath("$.rows", hasSize(31)))
                .andExpect(jsonPath("$.rows[0].key").value(from.toString()));
        Map<String, Object> report = read(getAs(admin.token(), "/api/admin/reports?group=doctor&from=" + day + "&to=" + day)
                .andExpect(status().isOk()).andReturn());
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rows = (List<Map<String, Object>>) report.get("rows");
        assertThat(rows).filteredOn(r -> doctor.id().equals(r.get("key"))).singleElement().satisfies(r -> {
            assertThat(r.get("total")).isEqualTo(2);
            assertThat(r.get("completed")).isEqualTo(1);
            assertThat(r.get("noShow")).isEqualTo(1);
            assertThat(r.get("revenue")).isEqualTo(549);
        });

        getAs(admin.token(), "/api/admin/reports?from=" + from + "&to=" + from.plusDays(366))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.to").exists());
        getAs(admin.token(), "/api/admin/reports?group=week").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.group").exists());
        String csv = text(getAs(admin.token(), "/api/admin/reports/export?group=doctor&from=" + day + "&to=" + day)
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, containsString("report-by-doctor-" + day)))
                .andReturn());
        assertThat(csv).contains("Revenue (simulated, INR)").contains(doctor.name() + ",2,1,0,1,549").contains("\r\nTotal,");
    }

    // ------------------------------------------------------------------------------ reviews, tickets

    @Test
    void moderationKeepsTheDoctorsRatingInStep() throws Exception {
        Person patient = patient("Ravi Review");
        Person doctor = doctor(false);
        String t = tag();
        String id = Ids.newId("rv");
        jdbc.sql("""
                        insert into reviews (id, doctor_id, patient_id, patient_name, rating, comment, date, status)
                        values (:id, :doctor, :patient, 'Ravi R.', 4, :comment, current_date, 'pending')
                        """)
                .param("id", id).param("doctor", doctor.id()).param("patient", patient.id())
                .param("comment", "Calm and thorough " + t).update();

        query("/api/admin/reviews", "status", "pending", "q", "thorough " + t)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].doctorName").value(doctor.name()));
        patch("/api/admin/reviews/" + id + "/status", Map.of("status", "published"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("published"));
        assertThat(reviewCount(doctor)).isEqualTo(1);
        patch("/api/admin/reviews/" + id + "/status", Map.of("status", "hidden"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("hidden"));
        assertThat(reviewCount(doctor)).isZero();
        patch("/api/admin/reviews/" + id + "/status", Map.of("status", "gone")).andExpect(status().isBadRequest());
        getAs(admin.token(), "/api/admin/reviews?rating=6").andExpect(status().isBadRequest());

        mvc.perform(MockMvcRequestBuilders.delete("/api/admin/reviews/" + id)
                        .header(HttpHeaders.AUTHORIZATION, bearer(admin.token())))
                .andExpect(status().isNoContent());
        assertThat(count("select count(*) from reviews where id = '" + id + "'")).isZero();
        mvc.perform(MockMvcRequestBuilders.delete("/api/admin/reviews/" + id)
                        .header(HttpHeaders.AUTHORIZATION, bearer(admin.token())))
                .andExpect(status().isNotFound());
    }

    @Test
    void supportWorksThroughTickets() throws Exception {
        String id = Ids.newId("tk");
        String reference = "TKT-" + id.substring(id.length() - 10).toUpperCase();
        jdbc.sql("""
                        insert into support_tickets (id, reference, name, email, category, subject, message, status,
                                                     created_at, updated_at)
                        values (:id, :reference, 'Tara Ticket', 'tara@example.test', 'booking', 'Slot vanished',
                                'The slot I picked disappeared.', 'open', now(), now())
                        """)
                .param("id", id).param("reference", reference).update();

        getAs(admin.token(), "/api/admin/tickets?status=open&q=" + reference)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].subject").value("Slot vanished"));
        getAs(admin.token(), "/api/admin/tickets").andExpect(status().isOk()).andExpect(jsonPath("$.items").isNotEmpty());
        getAs(admin.token(), "/api/admin/tickets?status=open").andExpect(status().isOk()).andExpect(jsonPath("$.items").isNotEmpty());
        patch("/api/admin/tickets/" + id + "/status", Map.of("status", "in-progress"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("in-progress"));
        assertThat(activity(reference)).extracting(r -> r.get("action")).containsExactly("ticket.in-progress");
        patch("/api/admin/tickets/" + id + "/status", Map.of("status", "closed")).andExpect(status().isBadRequest());
        getAs(admin.token(), "/api/admin/tickets?category=billing").andExpect(status().isBadRequest());
        patch("/api/admin/tickets/tk-nobody/status", Map.of("status", "resolved")).andExpect(status().isNotFound());
    }

    // --------------------------------------------------------------------------------------- helpers

    private static String tag() {
        String id = Ids.newId("x");
        return id.substring(id.length() - 6);
    }

    private Map<String, Object> form(String name, String registration) {
        Map<String, Object> f = new HashMap<>();
        f.put("name", name);
        f.put("gender", "female");
        f.put("specializationId", "general-physician");
        f.put("hospitalId", "h1");
        f.put("qualifications", List.of("MBBS", "MD (Medicine)"));
        f.put("registrationNo", registration);
        f.put("experienceYears", 8);
        f.put("languages", List.of("English", "Hindi"));
        f.put("fee", 600);
        f.put("videoFee", 500);
        f.put("modes", List.of("in-person", "video"));
        f.put("bioEn", "Physician with eight years of practice in family medicine and diabetes care.");
        f.put("schedule", Map.of("mon", List.of(Map.of("start", "09:00", "end", "13:00")),
                "thu", List.of(Map.of("start", "14:00", "end", "18:00"))));
        f.put("slotMinutes", 20);
        f.put("portrait", Map.of("skin", 3, "hair", "bun", "hairColor", "black", "facialHair", "none",
                "glasses", false, "bindi", true, "bg", "teal"));
        return f;
    }

    private static Map<String, Object> specialization(String name) {
        Map<String, Object> s = new HashMap<>();
        s.put("nameEn", name);
        s.put("nameHi", "निद्रा चिकित्सा");
        s.put("descEn", "Snoring, insomnia and sleep apnoea.");
        s.put("descHi", "खर्राटे, अनिद्रा और स्लीप एपनिया।");
        s.put("icon", "stethoscope");
        s.put("tone", "teal");
        s.put("active", false);
        return s;
    }

    /** A successful simulated payment of ₹549 for the appointment, made now; returns its reference. */
    private String payment(String appointmentId, Person patient, Person doctor) {
        String id = Ids.newId("pay");
        String txn = "SIM-" + id.substring(id.length() - 10).toUpperCase();
        jdbc.sql("""
                        insert into payments (id, appointment_id, patient_id, doctor_id, fee, platform_fee, discount, amount,
                                              method, method_label, status, txn_ref, created_at)
                        values (:id, :appointment, :patient, :doctor, 500, 49, 0, 549, 'upi', 'UPI', 'success', :txn, :at)
                        """)
                .param("id", id).param("appointment", appointmentId).param("patient", patient.id())
                .param("doctor", doctor.id()).param("txn", txn).param("at", Timestamp.from(Instant.now())).update();
        return txn;
    }

    /** A GET as the admin, with query parameters given as name, value pairs. */
    private ResultActions query(String url, String... params) throws Exception {
        MockHttpServletRequestBuilder request = MockMvcRequestBuilders.get(url)
                .header(HttpHeaders.AUTHORIZATION, bearer(admin.token()));
        for (int i = 0; i < params.length; i += 2) {
            request.param(params[i], params[i + 1]);
        }
        return mvc.perform(request);
    }

    private ResultActions patch(String url, Map<String, ?> body) throws Exception {
        return send(MockMvcRequestBuilders.patch(url), body);
    }

    private ResultActions put(String url, Map<String, ?> body) throws Exception {
        return send(MockMvcRequestBuilders.put(url), body);
    }

    private ResultActions send(MockHttpServletRequestBuilder request, Map<String, ?> body) throws Exception {
        return mvc.perform(request.header(HttpHeaders.AUTHORIZATION, bearer(admin.token()))
                .contentType(MediaType.APPLICATION_JSON).content(jsonMapper.writeValueAsString(body)));
    }

    private static String text(MvcResult result) {
        return new String(result.getResponse().getContentAsByteArray(), StandardCharsets.UTF_8);
    }

    private int count(String sql) {
        return jdbc.sql(sql).query(Integer.class).single();
    }

    private String patientStatus(Person patient) {
        return jdbc.sql("select status from patients where id = :id").param("id", patient.id()).query(String.class).single();
    }

    private String userStatus(String userId) {
        return jdbc.sql("select status from users where id = :id").param("id", userId).query(String.class).single();
    }

    private String doctorStatus(String id) {
        return jdbc.sql("select status from doctors where id = :id").param("id", id).query(String.class).single();
    }

    private int reviewCount(Person doctor) {
        return jdbc.sql("select review_count from doctors where id = :id").param("id", doctor.id())
                .query(Integer.class).single();
    }
}

package com.mediease.appointment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.mediease.activity.ActivityLog.Actor;
import com.mediease.appointment.AppointmentService.Caller;
import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import com.mediease.common.id.Ids;
import com.mediease.common.time.ClinicTime;
import com.mediease.support.IntegrationTest;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.json.JsonMapper;

/**
 * Booking and the appointment lifecycle. Each test makes its own patients and doctors (open every
 * day, 30-minute slots, at h1) so the DEMO DATA stays as other tests expect; the doctors are
 * retired after each test so the public catalogue keeps its counts.
 */
class AppointmentApiTest extends IntegrationTest {

    private static final String ALL_DAY = "{\"mon\":[{\"start\":\"00:00\",\"end\":\"24:00\"}],"
            + "\"tue\":[{\"start\":\"00:00\",\"end\":\"24:00\"}],\"wed\":[{\"start\":\"00:00\",\"end\":\"24:00\"}],"
            + "\"thu\":[{\"start\":\"00:00\",\"end\":\"24:00\"}],\"fri\":[{\"start\":\"00:00\",\"end\":\"24:00\"}],"
            + "\"sat\":[{\"start\":\"00:00\",\"end\":\"24:00\"}],\"sun\":[{\"start\":\"00:00\",\"end\":\"24:00\"}]}";

    @Autowired
    private JsonMapper jsonMapper;

    @Autowired
    private AppointmentService appointments;

    private record Person(String id, String userId, String name, String token) {
    }

    @AfterEach
    void retireTestDoctors() {
        jdbc.sql("update doctors set status = 'inactive' where id like 'dt-%' and status = 'active'").update();
    }

    // ---- Booking --------------------------------------------------------------------------------

    @Test
    void instantBookingIsConfirmedPaidSharedAndAnnounced() throws Exception {
        Person patient = patient("Asha Rao");
        Person doctor = doctor(true, "in-person,video");
        String member = familyMember(patient, "Kabir Rao");
        String record = record(patient);
        LocalDate day = today().plusDays(2);

        Map<String, Object> body = booking(doctor, day, "10:00", "video", "upi");
        body.put("memberId", member);
        body.put("coupon", " care10 ");
        body.put("methodLabel", "UPI · 9876543210@ybl");
        body.put("symptoms", List.of("Fever", " fever ", "Cough"));
        body.put("sharedRecordIds", List.of(record, record));
        body.put("reminderMinutesBefore", 30);

        MvcResult result = book(patient, body)
                .andExpect(status().isCreated())
                .andExpect(header().string(HttpHeaders.LOCATION, startsWith("/api/patient/appointments/a-")))
                .andExpect(jsonPath("$.code").value(startsWith("ME-")))
                .andExpect(jsonPath("$.status").value("confirmed"))
                .andExpect(jsonPath("$.patientId").value(patient.id()))
                .andExpect(jsonPath("$.memberId").value(member))
                .andExpect(jsonPath("$.patientName").value("Kabir Rao"))
                .andExpect(jsonPath("$.doctorName").value(doctor.name()))
                .andExpect(jsonPath("$.hospitalId").value("h1"))
                .andExpect(jsonPath("$.hospitalName").exists())
                .andExpect(jsonPath("$.date").value(day.toString()))
                .andExpect(jsonPath("$.time").value("10:00"))
                .andExpect(jsonPath("$.durationMin").value(30))
                .andExpect(jsonPath("$.mode").value("video"))
                .andExpect(jsonPath("$.fee").value(400))
                .andExpect(jsonPath("$.platformFee").value(49))
                .andExpect(jsonPath("$.discount").value(40))
                .andExpect(jsonPath("$.total").value(409))
                .andExpect(jsonPath("$.coupon").value("CARE10"))
                .andExpect(jsonPath("$.paymentStatus").value("paid"))
                .andExpect(jsonPath("$.paymentId").value(startsWith("pay-")))
                .andExpect(jsonPath("$.symptoms", contains("Fever", "Cough")))
                .andExpect(jsonPath("$.sharedRecordIds", contains(record)))
                .andExpect(jsonPath("$.reminderMinutesBefore").value(30))
                .andExpect(jsonPath("$.rescheduleCount").value(0))
                .andExpect(jsonPath("$.history[*].type", contains("booked", "payment", "confirmed")))
                .andExpect(jsonPath("$.history[1].note").value("Simulated payment of ₹409"))
                .andExpect(jsonPath("$.history[2].by").value("system"))
                .andReturn();
        Map<String, Object> appointment = read(result);
        String id = (String) appointment.get("id");
        String code = (String) appointment.get("code");
        assertThat(Instant.parse((String) appointment.get("startsAt")))
                .isEqualTo(ClinicTime.at(day, LocalTime.of(10, 0), ClinicTime.INDIA));
        assertThat(Instant.parse((String) appointment.get("endsAt")))
                .isEqualTo(ClinicTime.at(day, LocalTime.of(10, 30), ClinicTime.INDIA));

        Map<String, Object> payment = jdbc.sql("""
                        select amount, method, method_label, status, simulated, txn_ref from payments where appointment_id = :id
                        """).param("id", id).query().singleRow();
        assertThat(payment).containsEntry("amount", 409).containsEntry("method", "upi")
                .containsEntry("method_label", "UPI · 9876543210@ybl").containsEntry("status", "success")
                .containsEntry("simulated", true);
        assertThat((String) payment.get("txn_ref")).startsWith("SIM-");

        assertThat(jdbc.sql("select count(*) from record_shares where record_id = :r and doctor_id = :d")
                .param("r", record).param("d", doctor.id()).query(Integer.class).single()).isEqualTo(1);

        Map<String, Object> reminder = jdbc.sql("""
                        select member_id, type, title, date, time, notes, done from reminders where appointment_id = :id
                        """).param("id", id).query().singleRow();
        assertThat(reminder).containsEntry("member_id", member).containsEntry("type", "appointment")
                .containsEntry("title", "Video consultation with " + doctor.name())
                .containsEntry("notes", "Booking " + code).containsEntry("done", false);
        assertThat(reminder.get("date").toString()).isEqualTo(day.toString());

        assertThat(notifications(patient)).anySatisfy(n -> assertThat(n)
                .containsEntry("type", "appointment").containsEntry("title", "Appointment confirmed")
                .containsEntry("link", "/patient/appointments/" + id)
                .containsEntry("body", doctor.name() + " · " + SlotText.of(day, LocalTime.of(10, 0)).en() + " · " + code));
        assertThat(notifications(doctor)).anySatisfy(n -> assertThat(n)
                .containsEntry("type", "appointment").containsEntry("title", "New appointment")
                .containsEntry("link", "/doctor/appointments").containsEntry("priority", "normal")
                .containsEntry("body", "Kabir Rao · " + SlotText.of(day, LocalTime.of(10, 0)).en() + " · Video"));
        assertThat(activity("Appointment " + code)).anySatisfy(a -> assertThat(a)
                .containsEntry("action", "appointment.booked").containsEntry("actor_id", patient.userId())
                .containsEntry("details", doctor.name() + " · " + SlotText.of(day, LocalTime.of(10, 0)).en()));

        // The slot is now held: the public slots say so and a second booking is refused.
        assertThat(slots("/api/doctors/" + doctor.id() + "/slots?date=" + day)).anySatisfy(s -> assertThat(s)
                .containsEntry("time", "10:00").containsEntry("available", false).containsEntry("reason", "booked"));
        book(patient("Someone Else"), booking(doctor, day, "10:00", "in-person", "card"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("slot-taken"))
                .andExpect(jsonPath("$.error.message.en").value(startsWith("Sorry, someone just booked that time.")));
    }

    @Test
    void aRequestWaitsForTheDoctorAndPayLaterChargesNothing() throws Exception {
        Person patient = patient("Meera Iyer");
        Person doctor = doctor(false, "in-person");
        LocalDate day = today().plusDays(3);

        Map<String, Object> appointment = read(book(patient, booking(doctor, day, "11:30", "in-person", "pay-later"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("pending"))
                .andExpect(jsonPath("$.paymentStatus").value("pay-later"))
                .andExpect(jsonPath("$.paymentId").doesNotExist())
                .andExpect(jsonPath("$.fee").value(500))
                .andExpect(jsonPath("$.total").value(549))
                .andExpect(jsonPath("$.patientName").value("Meera Iyer"))
                .andExpect(jsonPath("$.memberId").doesNotExist())
                .andExpect(jsonPath("$.reminderMinutesBefore").value(60))
                .andExpect(jsonPath("$.history[*].type", contains("booked")))
                .andReturn());
        String id = (String) appointment.get("id");
        String code = (String) appointment.get("code");

        assertThat(count("select count(*) from payments where appointment_id = :id", id)).isZero();
        assertThat(jdbc.sql("select title from reminders where appointment_id = :id").param("id", id)
                .query(String.class).single()).isEqualTo("Visit with " + doctor.name());
        assertThat(notifications(patient)).anySatisfy(n -> assertThat(n)
                .containsEntry("title", "Request sent to the doctor")
                .containsEntry("body", doctor.name() + " will respond within 24 hours. Booking " + code + "."));
        assertThat(notifications(doctor)).anySatisfy(n -> assertThat(n)
                .containsEntry("type", "request").containsEntry("title", "New appointment request")
                .containsEntry("link", "/doctor/requests").containsEntry("priority", "high"));
    }

    @Test
    void aRetryWithTheSameIdempotencyKeyDoesNotBookTwice() throws Exception {
        Person patient = patient("Dev Malhotra");
        Person doctor = doctor(true, "in-person");
        LocalDate day = today().plusDays(2);
        String key = UUID.randomUUID().toString();
        Map<String, Object> body = booking(doctor, day, "09:00", "in-person", "card");

        String first = (String) read(book(patient, body, key).andExpect(status().isCreated()).andReturn()).get("id");
        String second = (String) read(book(patient, body, key).andExpect(status().isOk()).andReturn()).get("id");
        assertThat(second).isEqualTo(first);
        assertThat(count("select count(*) from appointments where patient_id = :id", patient.id())).isEqualTo(1);
        assertThat(count("select count(*) from payments where appointment_id = :id", first)).isEqualTo(1);

        // The same key with other details is not a retry: it is refused, and nothing more is booked.
        book(patient, with(new HashMap<>(body), "time", "11:00"), key)
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.error.code").value("key-reused"))
                .andExpect(jsonPath("$.error.message.hi").isNotEmpty());
        book(patient, with(new HashMap<>(body), "coupon", "CARE10"), key)
                .andExpect(status().isUnprocessableContent());
        assertThat(count("select count(*) from appointments where patient_id = :id", patient.id())).isEqualTo(1);
        // Fields sent in another order, or with spaces the server trims, are still the same booking.
        Map<String, Object> same = new TreeMap<>(body);
        same.put("reason", "  " + body.get("reason") + " ");
        book(patient, same, key).andExpect(status().isOk()).andExpect(jsonPath("$.id").value(first));

        // A key belongs to one patient: someone else's booking with it is a booking of its own.
        Person other = patient("Tara Singh");
        String theirs = (String) read(book(other, booking(doctor, day, "09:30", "in-person", "card"), key)
                .andExpect(status().isCreated()).andReturn()).get("id");
        assertThat(theirs).isNotEqualTo(first);

        book(patient, booking(doctor, day, "10:00", "in-person", "card"), "short")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.idempotencyKey").exists());
    }

    @Test
    void theWelcomeCouponIsForThePatientsFirstBookingOnly() throws Exception {
        Person patient = patient("Meera Joshi");
        Person doctor = doctor(true, "in-person");
        LocalDate day = today().plusDays(3);

        book(patient, with(booking(doctor, day, "09:00", "in-person", "upi"), "coupon", "welcome50"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.discount").value(50))
                .andExpect(jsonPath("$.coupon").value("WELCOME50"));

        // Any later booking is refused the coupon before anything is saved; other coupons still work.
        book(patient, with(booking(doctor, day, "09:30", "in-person", "upi"), "coupon", "WELCOME50"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("validation-failed"))
                .andExpect(jsonPath("$.error.fields.coupon").value("This coupon is only for your first booking."));
        assertThat(count("select count(*) from appointments where patient_id = :id", patient.id())).isEqualTo(1);
        book(patient, with(booking(doctor, day, "09:30", "in-person", "upi"), "coupon", "CARE10"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.coupon").value("CARE10"));

        // A booking for someone in the family is a booking too.
        Person parent = patient("Arjun Joshi");
        Map<String, Object> forChild = booking(doctor, day, "10:00", "in-person", "pay-later");
        forChild.put("memberId", familyMember(parent, "Ira Joshi"));
        book(parent, forChild).andExpect(status().isCreated());
        book(parent, with(booking(doctor, day, "10:30", "in-person", "upi"), "coupon", "WELCOME50"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.coupon").value("This coupon is only for your first booking."));

        // Visits that were cancelled or declined don't count, so a patient who never had one can still use it.
        Person newcomer = patient("Kavya Iyer");
        String cancelled = (String) read(book(newcomer, booking(doctor, day, "11:00", "in-person", "upi"))
                .andExpect(status().isCreated()).andReturn()).get("id");
        patientPost(newcomer, "/api/patient/appointments/" + cancelled + "/cancel", Map.of("reason", "Plans changed"))
                .andExpect(status().isOk());
        book(newcomer, with(booking(doctor, day, "11:30", "in-person", "upi"), "coupon", "WELCOME50"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.discount").value(50));

        // The price quote is public, so it can't know whose booking it is: it always shows the discount.
        mvc.perform(get("/api/doctors/" + doctor.id() + "/price?coupon=WELCOME50"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.discount").value(50));
    }

    @Test
    void aDoctorNotTakingNewPatientsStillSeesExistingOnes() throws Exception {
        Person doctor = doctor(true, "in-person");
        Person regular = patient("Rohan Mehta");
        insertAppointment(regular, doctor, Instant.now().minus(Duration.ofDays(20)), "completed", "paid");
        Person declined = patient("Sana Qureshi");
        insertAppointment(declined, doctor, Instant.now().minus(Duration.ofDays(5)), "rejected", "refunded");
        Person cancelled = patient("Tara Pillai");
        insertAppointment(cancelled, doctor, Instant.now().minus(Duration.ofDays(5)), "cancelled", "refunded");
        Person newcomer = patient("Uday Rao");
        jdbc.sql("update doctors set accepting_new_patients = false where id = :id").param("id", doctor.id()).update();
        LocalDate day = today().plusDays(3);

        // Someone the doctor has never seen is refused before anything is saved, with the booking page's words.
        book(newcomer, booking(doctor, day, "09:00", "in-person", "upi"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("doctor-unavailable"))
                .andExpect(jsonPath("$.error.message.en").value(
                        "This doctor is not taking new patients at the moment, but existing patients can still book."))
                .andExpect(jsonPath("$.error.message.hi").value(AppointmentService.NOT_ACCEPTING.hi()));
        assertThat(count("select count(*) from appointments where patient_id = :id", newcomer.id())).isZero();
        assertThat(count("select count(*) from payments where patient_id = :id", newcomer.id())).isZero();

        // People already on the doctor's patient list may book; a declined request doesn't put anyone there.
        book(regular, booking(doctor, day, "09:00", "in-person", "upi")).andExpect(status().isCreated());
        book(cancelled, booking(doctor, day, "09:30", "in-person", "upi")).andExpect(status().isCreated());
        book(declined, booking(doctor, day, "10:00", "in-person", "upi"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("doctor-unavailable"));

        // Each person in a family counts on their own: a child the doctor has never seen is a new patient.
        String child = familyMember(regular, "Mira Mehta");
        book(regular, with(booking(doctor, day, "10:30", "in-person", "upi"), "memberId", child))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("doctor-unavailable"));

        // Taking new patients again opens booking to everyone.
        jdbc.sql("update doctors set accepting_new_patients = true where id = :id").param("id", doctor.id()).update();
        book(newcomer, booking(doctor, day, "11:00", "in-person", "upi")).andExpect(status().isCreated());
        book(regular, with(booking(doctor, day, "11:30", "in-person", "upi"), "memberId", child))
                .andExpect(status().isCreated());
    }

    @Test
    void bookingIsCheckedBeforeAnythingIsSaved() throws Exception {
        Person patient = patient("Nisha Kapoor");
        Person doctor = doctor(true, "in-person");
        LocalDate day = today().plusDays(2);

        book(patient, new HashMap<>())
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("validation-failed"))
                .andExpect(jsonPath("$.error.fields.doctorId").exists())
                .andExpect(jsonPath("$.error.fields.date").exists())
                .andExpect(jsonPath("$.error.fields.time").exists())
                .andExpect(jsonPath("$.error.fields.mode").exists())
                .andExpect(jsonPath("$.error.fields.reason").exists())
                .andExpect(jsonPath("$.error.fields.method").exists());
        book(patient, with(booking(doctor, day, "9:5", "in-person", "upi"), "method", "cash"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.time").value("Pick a time such as 10:30."))
                .andExpect(jsonPath("$.error.fields.method").value("Choose how to pay."));

        Map<String, Object> wrong = booking(doctor, day, "10:00", "in-person", "card");
        wrong.put("coupon", "FREEVISIT");
        wrong.put("reminderMinutesBefore", 45);
        wrong.put("methodLabel", "Card 4111-1111-1111-1111");
        book(patient, wrong)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.coupon").value("This coupon code isn't valid."))
                .andExpect(jsonPath("$.error.fields.reminderMinutesBefore").exists())
                .andExpect(jsonPath("$.error.fields.methodLabel").value("Don't enter full card or account numbers."));

        book(patient, booking(doctor, day, "10:00", "video", "upi"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error.code").value("mode-unavailable"));
        book(patient, with(booking(doctor, day, "10:00", "in-person", "upi"), "doctorId", "d25"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.error.code").value("doctor-unavailable"));
        book(patient, with(booking(doctor, day, "10:00", "in-person", "upi"), "doctorId", "d404"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.error.code").value("doctor-unavailable"));
        book(patient, booking(doctor, today().plusDays(30), "10:00", "in-person", "upi"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error.code").value("too-far"));
        book(patient, booking(doctor, today().minusDays(1), "10:00", "in-person", "upi"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error.fields.date").exists());
        book(patient, booking(doctor, day, "10:10", "in-person", "upi"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.time").value("Pick one of the doctor's open times."));
        book(patient, booking(doctor, today(), "00:00", "in-person", "upi"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.time").value("Pick a time at least 15 minutes from now."));
        book(patient, with(booking(doctor, day, "10:00", "in-person", "upi"), "memberId", "f4"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.memberId").value("Choose someone from your family list."));
        book(patient, with(booking(doctor, day, "10:00", "in-person", "upi"), "sharedRecordIds", List.of("r1")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.sharedRecordIds").exists());
        String someoneElses = jdbc.sql("select id from appointments where patient_id = 'p1' order by id limit 1")
                .query(String.class).single();
        book(patient, with(booking(doctor, day, "10:00", "in-person", "upi"), "followUpOf", someoneElses))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.followUpOf").value("Choose one of your own appointments."));
        book(patient, with(booking(doctor, day, "10:00", "in-person", "upi"), "simulateFailure", true))
                .andExpect(status().isPaymentRequired())
                .andExpect(jsonPath("$.error.code").value("payment-failed"));

        assertThat(count("select count(*) from appointments where patient_id = :id", patient.id())).isZero();
        assertThat(count("select count(*) from payments where patient_id = :id", patient.id())).isZero();
        assertThat(slots("/api/doctors/" + doctor.id() + "/slots?date=" + day)).anySatisfy(s -> assertThat(s)
                .containsEntry("time", "10:00").containsEntry("available", true));

        String body = jsonMapper.writeValueAsString(booking(doctor, day, "10:00", "in-person", "upi"));
        mvc.perform(post("/api/patient/appointments").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isUnauthorized());
        mvc.perform(post("/api/patient/appointments").header(HttpHeaders.AUTHORIZATION, bearer(doctor.token()))
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isForbidden());
    }

    // ---- Rescheduling ---------------------------------------------------------------------------

    @Test
    void patientsMoveWithinTheLimitsAndDoctorsMoveFreely() throws Exception {
        Person patient = patient("Ravi Kumar");
        Person neighbour = patient("Lata Joshi");
        Person doctor = doctor(true, "in-person");
        LocalDate day = today().plusDays(4);
        Map<String, Object> mine = read(book(patient, booking(doctor, day, "10:00", "in-person", "upi"))
                .andExpect(status().isCreated()).andReturn());
        String id = (String) mine.get("id");
        String code = (String) mine.get("code");
        book(neighbour, booking(doctor, day, "10:30", "in-person", "upi")).andExpect(status().isCreated());

        patientPost(patient, "/api/patient/appointments/" + id + "/reschedule", Map.of("date", day.toString(), "time", "10:30"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("slot-taken"))
                .andExpect(jsonPath("$.error.message.en").value("That time is no longer free. Please pick another slot."));
        List<Map<String, Object>> slots = slots(patient, "/api/patient/appointments/" + id + "/slots?date=" + day);
        assertThat(slots).anySatisfy(s -> assertThat(s).containsEntry("time", "10:00").containsEntry("available", true));
        assertThat(slots).anySatisfy(s -> assertThat(s).containsEntry("time", "10:30").containsEntry("available", false));
        patientPost(patient, "/api/patient/appointments/" + id + "/reschedule", Map.of("date", day.toString(), "time", "10:00"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.time").value("Pick a different time."));

        patientPost(patient, "/api/patient/appointments/" + id + "/reschedule", Map.of("date", day.toString(), "time", "11:00"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.time").value("11:00"))
                .andExpect(jsonPath("$.rescheduleCount").value(1))
                .andExpect(jsonPath("$.history[-1:].type", contains("rescheduled")))
                .andExpect(jsonPath("$.history[-1:].by", contains("patient")))
                .andExpect(jsonPath("$.history[-1:].note", contains(
                        SlotText.of(day, LocalTime.of(10, 0)).en() + " → " + SlotText.of(day, LocalTime.of(11, 0)).en())));
        Map<String, Object> reminder = jdbc.sql("select date, time from reminders where appointment_id = :id")
                .param("id", id).query().singleRow();
        assertThat(reminder.get("time").toString()).isEqualTo("11:00:00");
        assertThat(notifications(doctor)).anySatisfy(n -> assertThat(n)
                .containsEntry("title", "Appointment rescheduled").extractingByKey("body").asString().startsWith(code + ": "));

        LocalDate next = day.plusDays(1);
        patientPost(patient, "/api/patient/appointments/" + id + "/reschedule", Map.of("date", next.toString(), "time", "09:00"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.date").value(next.toString()))
                .andExpect(jsonPath("$.rescheduleCount").value(2));
        patientPost(patient, "/api/patient/appointments/" + id + "/reschedule", Map.of("date", next.toString(), "time", "09:30"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("reschedule-blocked"))
                .andExpect(jsonPath("$.error.message.en").value("This appointment has already been rescheduled 2 times, the maximum."));

        // The doctor can still move it, and their move is not counted.
        doctorPost(doctor, "/api/doctor/appointments/" + id + "/reschedule", Map.of("date", next.toString(), "time", "12:00"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.time").value("12:00"))
                .andExpect(jsonPath("$.rescheduleCount").value(2))
                .andExpect(jsonPath("$.history[-1:].by", contains("doctor")));
        assertThat(notifications(patient)).anySatisfy(n -> assertThat(n)
                .containsEntry("title", "Appointment rescheduled")
                .extractingByKey("body").asString().startsWith(doctor.name() + ": " + code + ": "));
        assertThat(slots("/api/doctors/" + doctor.id() + "/slots?date=" + day)).anySatisfy(s -> assertThat(s)
                .containsEntry("time", "11:00").containsEntry("available", true));
    }

    @Test
    void patientsCannotMoveAVisitThatStartsWithinTwoHours() throws Exception {
        Person patient = patient("Kiran Das");
        Person doctor = doctor(true, "in-person");
        String id = insertAppointment(patient, doctor, Instant.now().plus(Duration.ofMinutes(60)), "confirmed", "paid");
        LocalDate day = today().plusDays(2);

        patientPost(patient, "/api/patient/appointments/" + id + "/reschedule", Map.of("date", day.toString(), "time", "15:00"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("reschedule-blocked"))
                .andExpect(jsonPath("$.error.message.en").value("Appointments can't be moved less than 2 hours before they start."));
        doctorPost(doctor, "/api/doctor/appointments/" + id + "/reschedule", Map.of("date", day.toString(), "time", "15:00"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.date").value(day.toString()));
    }

    // ---- Cancelling -----------------------------------------------------------------------------

    @Test
    void cancellingRefundsByTheRules() throws Exception {
        Person patient = patient("Farah Khan");
        Person doctor = doctor(true, "in-person");
        Person requests = doctor(false, "in-person");
        LocalDate day = today().plusDays(2);

        // Well ahead: a full simulated refund.
        Map<String, Object> early = read(book(patient, booking(doctor, day, "10:00", "in-person", "upi"))
                .andExpect(status().isCreated()).andReturn());
        String earlyId = (String) early.get("id");
        patientPost(patient, "/api/patient/appointments/" + earlyId + "/cancel", Map.of("reason", " Feeling better "))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.refund").value(549))
                .andExpect(jsonPath("$.appointment.status").value("cancelled"))
                .andExpect(jsonPath("$.appointment.cancelReason").value("Feeling better"))
                .andExpect(jsonPath("$.appointment.cancelledBy").value("patient"))
                .andExpect(jsonPath("$.appointment.paymentStatus").value("refunded"))
                .andExpect(jsonPath("$.appointment.history[-2:].type", contains("cancelled", "refund")))
                .andExpect(jsonPath("$.appointment.history[-1:].note", contains("Simulated refund of ₹549")));
        Map<String, Object> payment = jdbc.sql("select status, refund_amount, refunded_at from payments where appointment_id = :id")
                .param("id", earlyId).query().singleRow();
        assertThat(payment).containsEntry("status", "refunded").containsEntry("refund_amount", 549);
        assertThat(payment.get("refunded_at")).isNotNull();
        assertThat(count("select count(*) from reminders where appointment_id = :id", earlyId)).isZero();
        assertThat(notifications(doctor)).anySatisfy(n -> assertThat(n)
                .containsEntry("title", "Appointment cancelled by patient")
                .containsEntry("body", "Farah Khan · " + SlotText.of(day, LocalTime.of(10, 0)).en() + " (" + early.get("code") + ")"));
        assertThat(notifications(patient)).anySatisfy(n -> assertThat(n)
                .containsEntry("title", "Appointment cancelled").containsEntry("priority", "normal")
                .containsEntry("body", doctor.name() + " · " + early.get("code") + ". A simulated refund of ₹549 was issued."));
        patientPost(patient, "/api/patient/appointments/" + earlyId + "/cancel", Map.of("reason", "Again"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("not-active"));

        // A confirmed visit less than four hours away: no refund.
        String late = (String) read(book(patient, booking(doctor, day, "11:00", "in-person", "upi"))
                .andExpect(status().isCreated()).andReturn()).get("id");
        moveStart(late, Instant.now().plus(Duration.ofHours(2)));
        patientPost(patient, "/api/patient/appointments/" + late + "/cancel", Map.of("reason", "Plans changed"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.refund").value(0))
                .andExpect(jsonPath("$.appointment.paymentStatus").value("paid"));
        assertThat(jdbc.sql("select status from payments where appointment_id = :id").param("id", late)
                .query(String.class).single()).isEqualTo("success");

        // A request that was never accepted is refunded in full, however close.
        String request = (String) read(book(patient, booking(requests, day, "12:00", "in-person", "wallet"))
                .andExpect(status().isCreated()).andReturn()).get("id");
        moveStart(request, Instant.now().plus(Duration.ofHours(1)));
        patientPost(patient, "/api/patient/appointments/" + request + "/cancel", Map.of("reason", "Found another slot"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.refund").value(549));

        // Once the visit has started it cannot be cancelled.
        String started = (String) read(book(patient, booking(doctor, day, "13:00", "in-person", "upi"))
                .andExpect(status().isCreated()).andReturn()).get("id");
        moveStart(started, Instant.now().minus(Duration.ofMinutes(5)));
        patientPost(patient, "/api/patient/appointments/" + started + "/cancel", Map.of("reason", "Too late"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.message.en").value("This appointment has already started, so it can't be cancelled."));

        patientPost(patient, "/api/patient/appointments/" + started + "/cancel", Map.of("reason", " "))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.reason").value("Give a reason."));
        patientPost(patient("Not The Owner"), "/api/patient/appointments/" + started + "/cancel", Map.of("reason", "Mine?"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.message.en").value("Appointment not found."));
    }

    @Test
    void aDoctorsCancellationAlwaysRefundsInFull() throws Exception {
        Person patient = patient("Omar Sheikh");
        Person doctor = doctor(true, "in-person");
        String id = (String) read(book(patient, booking(doctor, today().plusDays(2), "10:00", "in-person", "upi"))
                .andExpect(status().isCreated()).andReturn()).get("id");
        moveStart(id, Instant.now().plus(Duration.ofHours(1)));

        doctorPost(doctor, "/api/doctor/appointments/" + id + "/cancel", Map.of("reason", "Emergency surgery"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.refund").value(549))
                .andExpect(jsonPath("$.appointment.cancelledBy").value("doctor"));
        assertThat(notifications(patient)).anySatisfy(n -> assertThat(n)
                .containsEntry("title", "Appointment cancelled").containsEntry("priority", "high"));
        assertThat(notifications(doctor)).noneSatisfy(n -> assertThat(n).containsEntry("title", "Appointment cancelled by patient"));
    }

    // ---- An admin's side (the admin pages call these) -------------------------------------------

    @Test
    void anAdminSeesCancelsAndAnswersAnyAppointment() throws Exception {
        Person patient = patient("Rhea Kapoor");
        Person doctor = doctor(true, "in-person");
        Person requests = doctor(false, "in-person");
        Caller admin = Caller.admin(new Actor("u-admin-test", "Test Admin", "admin"));
        LocalDate day = today().plusDays(2);

        Map<String, Object> booked = read(book(patient, booking(doctor, day, "10:00", "in-person", "upi"))
                .andExpect(status().isCreated()).andReturn());
        String id = (String) booked.get("id");
        assertThat(appointments.view(admin, id).patientName()).isEqualTo("Rhea Kapoor");
        assertThatThrownBy(() -> appointments.list(admin, null)).isInstanceOf(IllegalArgumentException.class);

        // Within the patient's no-refund window, an admin's cancellation still refunds in full.
        moveStart(id, Instant.now().plus(Duration.ofHours(1)));
        CancelResult cancelled = appointments.cancel(admin, id, "Clinic closed for the day");
        assertThat(cancelled.refund()).isEqualTo(549);
        assertThat(cancelled.appointment().cancelledBy()).isEqualTo("admin");
        assertThat(cancelled.appointment().history()).anySatisfy(e -> assertThat(e.type() + "|" + e.by())
                .isEqualTo("cancelled|admin"));
        assertThat(notifications(patient)).anySatisfy(n -> assertThat(n)
                .containsEntry("title", "Appointment cancelled").containsEntry("priority", "high")
                .containsEntry("body", doctor.name() + " · " + booked.get("code")
                        + " was cancelled by MediEase. A simulated refund of ₹549 was issued."));
        assertThat(notifications(doctor)).anySatisfy(n -> assertThat(n)
                .containsEntry("title", "An admin changed an appointment")
                .containsEntry("body", "Rhea Kapoor · " + SlotText.of(cancelled.appointment().date(),
                        LocalTime.parse(cancelled.appointment().time())).en()
                        + " (" + booked.get("code") + ") was cancelled by MediEase."));
        assertThat(jdbc.sql("select level from activity_log where actor_id = 'u-admin-test' and action = 'appointment.cancelled'")
                .query(String.class).list()).containsExactly("warning");

        // A request: the admin may accept it for the doctor, and the doctor hears of it.
        String request = (String) read(book(patient, booking(requests, day, "11:00", "in-person", "upi"))
                .andExpect(status().isCreated()).andReturn()).get("id");
        AppointmentView accepted = appointments.accept(admin, request);
        assertThat(accepted.status()).isEqualTo("confirmed");
        assertThat(accepted.history().getLast().by()).isEqualTo("admin");
        assertThat(notifications(requests)).anySatisfy(n -> assertThat(n)
                .containsEntry("title", "An admin changed an appointment")
                .hasEntrySatisfying("body", body -> assertThat((String) body).endsWith(" was confirmed by MediEase.")));
        // The doctor's own answer tells nobody that an admin acted.
        String own = (String) read(book(patient, booking(requests, day, "12:00", "in-person", "upi"))
                .andExpect(status().isCreated()).andReturn()).get("id");
        doctorPost(requests, "/api/doctor/appointments/" + own + "/accept", null).andExpect(status().isOk());
        assertThat(notifications(requests).stream().filter(n -> "An admin changed an appointment".equals(n.get("title"))))
                .hasSize(1);

        assertThatThrownBy(() -> appointments.view(admin, "a-nothing-here"))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.NOT_FOUND));
    }

    // ---- The doctor's side ----------------------------------------------------------------------

    @Test
    void doctorsAcceptAndDeclineRequests() throws Exception {
        Person patient = patient("Ishaan Gupta");
        Person doctor = doctor(false, "in-person");
        LocalDate day = today().plusDays(2);
        String first = (String) read(book(patient, booking(doctor, day, "10:00", "in-person", "upi"))
                .andExpect(status().isCreated()).andReturn()).get("id");

        doctorPost(doctor, "/api/doctor/appointments/" + first + "/accept", null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("confirmed"))
                .andExpect(jsonPath("$.history[-1:].by", contains("doctor")));
        doctorPost(doctor, "/api/doctor/appointments/" + first + "/accept", null)
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("confirmed"));
        assertThat(count("select count(*) from appointment_events where appointment_id = :id and type = 'confirmed'", first))
                .isEqualTo(1);
        assertThat(notifications(patient)).anySatisfy(n -> assertThat(n)
                .containsEntry("title", "Your appointment is confirmed")
                .containsEntry("body", doctor.name() + " accepted your request for " + SlotText.of(day, LocalTime.of(10, 0)).en() + "."));
        doctorPost(doctor, "/api/doctor/appointments/" + first + "/reject", Map.of("reason", "Too late"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.error.code").value("not-active"));

        String paid = (String) read(book(patient, booking(doctor, day, "11:00", "in-person", "upi"))
                .andExpect(status().isCreated()).andReturn()).get("id");
        doctorPost(doctor, "/api/doctor/appointments/" + paid + "/reject", Map.of())
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error.fields.reason").exists());
        doctorPost(doctor, "/api/doctor/appointments/" + paid + "/reject", Map.of("reason", "On leave that day."))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("rejected"))
                .andExpect(jsonPath("$.rejectReason").value("On leave that day."))
                .andExpect(jsonPath("$.paymentStatus").value("refunded"))
                .andExpect(jsonPath("$.history[*].type", contains("booked", "payment", "rejected", "refund")));
        assertThat(count("select count(*) from reminders where appointment_id = :id", paid)).isZero();
        assertThat(notifications(patient)).anySatisfy(n -> assertThat(n)
                .containsEntry("title", "Appointment request declined").containsEntry("priority", "high")
                .containsEntry("body", doctor.name() + " couldn't take this booking: On leave that day."
                        + " A full simulated refund of ₹549 was issued."));
        doctorPost(doctor, "/api/doctor/appointments/" + paid + "/reject", Map.of("reason", "Still on leave"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.rejectReason").value("On leave that day."));

        String later = (String) read(book(patient, booking(doctor, day, "12:00", "in-person", "pay-later"))
                .andExpect(status().isCreated()).andReturn()).get("id");
        doctorPost(doctor, "/api/doctor/appointments/" + later + "/reject", Map.of("reason", "Fully booked"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paymentStatus").value("pay-later"));

        String passed = (String) read(book(patient, booking(doctor, day, "13:00", "in-person", "upi"))
                .andExpect(status().isCreated()).andReturn()).get("id");
        moveStart(passed, Instant.now().minus(Duration.ofMinutes(1)));
        doctorPost(doctor, "/api/doctor/appointments/" + passed + "/accept", null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.message.en").value("The time of this request has passed."));

        doctorPost(doctor(false, "in-person"), "/api/doctor/appointments/" + passed + "/accept", null)
                .andExpect(status().isNotFound());
        assertThat(activity("Appointment " + jdbc.sql("select code from appointments where id = :id").param("id", paid)
                .query(String.class).single())).anySatisfy(a -> assertThat(a)
                .containsEntry("action", "appointment.rejected").containsEntry("actor_id", doctor.userId()));
    }

    @Test
    void doctorsCompleteVisitsAndMarkMissedOnes() throws Exception {
        Person patient = patient("Sana Mirza");
        Person doctor = doctor(true, "in-person");
        Person requests = doctor(false, "in-person");
        LocalDate day = today().plusDays(2);
        int served = count("select patients_served from doctors where id = :id", doctor.id());

        String visit = (String) read(book(patient, booking(doctor, day, "10:00", "in-person", "pay-later"))
                .andExpect(status().isCreated()).andReturn()).get("id");
        doctorPost(doctor, "/api/doctor/appointments/" + visit + "/complete", null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.message.en").value("You can complete a visit from 15 minutes before it starts."));
        String request = (String) read(book(patient, booking(requests, day, "10:00", "in-person", "upi"))
                .andExpect(status().isCreated()).andReturn()).get("id");
        doctorPost(requests, "/api/doctor/appointments/" + request + "/complete", null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.message.en").value("Accept this request before completing the visit."));

        moveStart(visit, Instant.now().plus(Duration.ofMinutes(10)));
        doctorPost(doctor, "/api/doctor/appointments/" + visit + "/complete", null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("completed"))
                .andExpect(jsonPath("$.paymentStatus").value("paid"))
                .andExpect(jsonPath("$.paymentId").value(startsWith("pay-")))
                .andExpect(jsonPath("$.history[-2:].type", contains("payment", "completed")))
                .andExpect(jsonPath("$.history[-2:].note", contains("Simulated payment of ₹549 at the clinic")));
        Map<String, Object> payment = jdbc.sql("select method, method_label, amount, status from payments where appointment_id = :id")
                .param("id", visit).query().singleRow();
        assertThat(payment).containsEntry("method", "pay-later").containsEntry("method_label", "Paid at clinic (simulated)")
                .containsEntry("amount", 549).containsEntry("status", "success");
        assertThat(count("select patients_served from doctors where id = :id", doctor.id())).isEqualTo(served + 1);
        assertThat(jdbc.sql("select done from reminders where appointment_id = :id").param("id", visit)
                .query(Boolean.class).single()).isTrue();
        assertThat(notifications(patient)).anySatisfy(n -> assertThat(n)
                .containsEntry("type", "review").containsEntry("title", "How was your visit?"));
        doctorPost(doctor, "/api/doctor/appointments/" + visit + "/complete", null).andExpect(status().isOk());
        assertThat(count("select patients_served from doctors where id = :id", doctor.id())).isEqualTo(served + 1);
        doctorPost(doctor, "/api/doctor/appointments/" + visit + "/no-show", null)
                .andExpect(status().isConflict()).andExpect(jsonPath("$.error.code").value("not-active"));
        patientPost(patient, "/api/patient/appointments/" + visit + "/cancel", Map.of("reason", "Done already"))
                .andExpect(status().isConflict());

        String missed = (String) read(book(patient, booking(doctor, day, "11:00", "in-person", "upi"))
                .andExpect(status().isCreated()).andReturn()).get("id");
        doctorPost(doctor, "/api/doctor/appointments/" + missed + "/no-show", null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.message.en").value("You can mark a visit as missed once its time has started."));
        moveStart(missed, Instant.now().minus(Duration.ofMinutes(10)));
        doctorPost(doctor, "/api/doctor/appointments/" + missed + "/no-show", null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("no-show"))
                .andExpect(jsonPath("$.history[-1:].note", contains("Marked as missed")));
        doctorPost(doctor, "/api/doctor/appointments/" + missed + "/no-show", null).andExpect(status().isOk());
        assertThat(notifications(patient)).anySatisfy(n -> assertThat(n).containsEntry("title", "Missed appointment"));
    }

    // ---- Lists ----------------------------------------------------------------------------------

    @Test
    void listsAreSplitIntoUpcomingAndPast() throws Exception {
        Person patient = patient("Vikram Bose");
        Person doctor = doctor(true, "in-person,video");
        LocalDate day = today().plusDays(2);
        String later = (String) read(book(patient, booking(doctor, day.plusDays(1), "10:00", "in-person", "upi"))
                .andExpect(status().isCreated()).andReturn()).get("id");
        String sooner = (String) read(book(patient, booking(doctor, day, "15:00", "video", "upi"))
                .andExpect(status().isCreated()).andReturn()).get("id");
        String cancelled = (String) read(book(patient, booking(doctor, day, "09:00", "in-person", "upi"))
                .andExpect(status().isCreated()).andReturn()).get("id");
        patientPost(patient, "/api/patient/appointments/" + cancelled + "/cancel", Map.of("reason", "Not needed"))
                .andExpect(status().isOk());
        String done = insertAppointment(patient, doctor, Instant.now().minus(Duration.ofDays(2)), "completed", "paid");

        assertThat(ids(page(patient.token(), "/api/patient/appointments"))).containsExactly(sooner, later);
        assertThat(ids(page(patient.token(), "/api/patient/appointments?scope=past"))).containsExactly(cancelled, done);
        Map<String, Object> second = page(patient.token(), "/api/patient/appointments?scope=all&page=1&size=1");
        assertThat(second).containsEntry("total", 4).containsEntry("page", 1).containsEntry("size", 1);
        assertThat(ids(second)).containsExactly(sooner);
        mvc.perform(get("/api/patient/appointments?scope=soon").header(HttpHeaders.AUTHORIZATION, bearer(patient.token())))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.scope").value("Choose upcoming, past or all."));

        assertThat(ids(page(doctor.token(), "/api/doctor/appointments?scope=all&date=" + day)))
                .containsExactly(cancelled, sooner);
        assertThat(ids(page(doctor.token(), "/api/doctor/appointments?scope=all&status=cancelled"))).containsExactly(cancelled);
        mvc.perform(get("/api/doctor/appointments?status=lost").header(HttpHeaders.AUTHORIZATION, bearer(doctor.token())))
                .andExpect(status().isBadRequest());

        mvc.perform(get("/api/doctor/appointments/" + sooner).header(HttpHeaders.AUTHORIZATION, bearer(doctor.token())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mode").value("video"))
                .andExpect(jsonPath("$.patientName").value("Vikram Bose"));
        mvc.perform(get("/api/patient/appointments/" + sooner).header(HttpHeaders.AUTHORIZATION, bearer(patient.token())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.history", hasSize(3)));
        mvc.perform(get("/api/doctor/appointments/" + sooner)
                        .header(HttpHeaders.AUTHORIZATION, bearer(doctor(true, "in-person").token())))
                .andExpect(status().isNotFound());
        mvc.perform(get("/api/patient/appointments/" + sooner)
                        .header(HttpHeaders.AUTHORIZATION, bearer(patient("Stranger").token())))
                .andExpect(status().isNotFound());
    }

    // ---- Price ----------------------------------------------------------------------------------

    @Test
    void priceQuotesArePublicAndMatchBooking() throws Exception {
        mvc.perform(get("/api/doctors/d1/price"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fee").value(500))
                .andExpect(jsonPath("$.platformFee").value(49))
                .andExpect(jsonPath("$.discount").value(0))
                .andExpect(jsonPath("$.total").value(549))
                .andExpect(jsonPath("$.coupon").doesNotExist());
        mvc.perform(get("/api/doctors/d1/price?mode=video")).andExpect(jsonPath("$.total").value(449));
        mvc.perform(get("/api/doctors/d1/price?coupon=welcome50"))
                .andExpect(jsonPath("$.discount").value(50))
                .andExpect(jsonPath("$.total").value(499))
                .andExpect(jsonPath("$.coupon").value("WELCOME50"));
        mvc.perform(get("/api/doctors/d1/price?mode=video&coupon=CARE10"))
                .andExpect(jsonPath("$.discount").value(40))
                .andExpect(jsonPath("$.total").value(409));
        mvc.perform(get("/api/doctors/d1/price?coupon=NOPE"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.coupon").value("This coupon code isn't valid."));
        mvc.perform(get("/api/doctors/d17/price?mode=video"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("mode-unavailable"));
        mvc.perform(get("/api/doctors/d25/price"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.message.en").value("Doctor not found."));
        mvc.perform(get("/api/doctors/d1/price?mode=phone"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.mode").exists());
    }

    // ---- Helpers --------------------------------------------------------------------------------

    private static LocalDate today() {
        return LocalDate.now(ClinicTime.INDIA);
    }

    private Person patient(String name) {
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
    private Person doctor(boolean instantBooking, String modes) {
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
                        select :id, :user, :name, 'female', 'general-physician', 'h1', 500, 400, string_to_array(:modes, ','),
                               d.bio, cast(:schedule as jsonb), 30, :instant, 'active', current_date, d.portrait
                          from doctors d where d.id = 'd1'
                        """)
                .param("id", id).param("user", userId).param("name", name).param("modes", modes)
                .param("schedule", ALL_DAY).param("instant", instantBooking).update();
        return new Person(id, userId, name, token(userId, "doctor"));
    }

    private String familyMember(Person patient, String name) {
        String id = Ids.newId("f");
        jdbc.sql("insert into family_members (id, owner_id, name, relation, created_at) values (:id, :owner, :name, 'child', now())")
                .param("id", id).param("owner", patient.id()).param("name", name).update();
        return id;
    }

    private String record(Person patient) {
        String id = Ids.newId("r");
        jdbc.sql("""
                        insert into medical_records (id, patient_id, title, type, date, source, created_at)
                        values (:id, :patient, 'Blood test', 'lab-report', current_date, 'uploaded', now())
                        """)
                .param("id", id).param("patient", patient.id()).update();
        return id;
    }

    /** An appointment written straight to the database, for times the API would not accept. */
    private String insertAppointment(Person patient, Person doctor, Instant start, String status, String paymentStatus) {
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

    /** Moves an appointment in the database, to test rules that depend on how soon it starts. */
    private void moveStart(String id, Instant start) {
        Instant startsAt = start.truncatedTo(ChronoUnit.MINUTES);
        ZonedDateTime local = startsAt.atZone(ClinicTime.INDIA);
        jdbc.sql("""
                        update appointments set date = :date, time = :time, starts_at = :startsAt, ends_at = :endsAt
                         where id = :id""")
                .param("date", local.toLocalDate()).param("time", local.toLocalTime())
                .param("startsAt", Timestamp.from(startsAt))
                .param("endsAt", Timestamp.from(startsAt.plus(Duration.ofMinutes(30))))
                .param("id", id).update();
    }

    private static Map<String, Object> booking(Person doctor, LocalDate date, String time, String mode, String method) {
        Map<String, Object> body = new HashMap<>();
        body.put("doctorId", doctor.id());
        body.put("date", date.toString());
        body.put("time", time);
        body.put("mode", mode);
        body.put("reason", "Fever and a cough for three days");
        body.put("method", method);
        return body;
    }

    private static Map<String, Object> with(Map<String, Object> body, String key, Object value) {
        body.put(key, value);
        return body;
    }

    private ResultActions book(Person patient, Map<String, Object> body) throws Exception {
        return book(patient, body, null);
    }

    private ResultActions book(Person patient, Map<String, Object> body, String idempotencyKey) throws Exception {
        MockHttpServletRequestBuilder request = post("/api/patient/appointments")
                .header(HttpHeaders.AUTHORIZATION, bearer(patient.token()))
                .contentType(MediaType.APPLICATION_JSON)
                .content(jsonMapper.writeValueAsString(body));
        if (idempotencyKey != null) {
            request.header("Idempotency-Key", idempotencyKey);
        }
        return mvc.perform(request);
    }

    private ResultActions patientPost(Person patient, String url, Map<String, ?> body) throws Exception {
        return postAs(patient.token(), url, body);
    }

    private ResultActions doctorPost(Person doctor, String url, Map<String, ?> body) throws Exception {
        return postAs(doctor.token(), url, body);
    }

    private ResultActions postAs(String token, String url, Map<String, ?> body) throws Exception {
        MockHttpServletRequestBuilder request = post(url).header(HttpHeaders.AUTHORIZATION, bearer(token));
        if (body != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(jsonMapper.writeValueAsString(body));
        }
        return mvc.perform(request);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> read(MvcResult result) throws Exception {
        return jsonMapper.readValue(result.getResponse().getContentAsString(StandardCharsets.UTF_8), Map.class);
    }

    private Map<String, Object> page(String token, String url) throws Exception {
        return read(mvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isOk()).andReturn());
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> slots(String url) throws Exception {
        String body = mvc.perform(get(url)).andExpect(status().isOk()).andReturn().getResponse()
                .getContentAsString(StandardCharsets.UTF_8);
        return jsonMapper.readValue(body, List.class);
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> slots(Person person, String url) throws Exception {
        String body = mvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, bearer(person.token())))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        return jsonMapper.readValue(body, List.class);
    }

    private static List<String> ids(Map<String, Object> page) {
        return ((List<?>) page.get("items")).stream().map(item -> (String) ((Map<?, ?>) item).get("id")).toList();
    }

    private List<Map<String, Object>> notifications(Person person) {
        return jdbc.sql("""
                        select type, title ->> 'en' as title, body ->> 'en' as body, link, priority
                          from notifications where user_id = :user order by created_at, id
                        """)
                .param("user", person.userId()).query().listOfRows();
    }

    private List<Map<String, Object>> activity(String target) {
        return jdbc.sql("select action, actor_id, details from activity_log where target = :target")
                .param("target", target).query().listOfRows();
    }

    private int count(String sql, String id) {
        return jdbc.sql(sql).param("id", id).query(Integer.class).single();
    }
}

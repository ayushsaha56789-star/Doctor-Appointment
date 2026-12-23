package com.mediease.appointment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.mediease.appointment.AppointmentTimers.Result;
import com.mediease.support.ClinicTest;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * The appointment timers (B5): unanswered requests expire, visits nobody completed are marked as
 * missed, and visit reminders are shown in the app. Each test runs the timers over its own doctors
 * only; the scheduled run is off in tests.
 */
class AppointmentTimersTest extends ClinicTest {

    @Autowired
    private AppointmentTimers timers;

    @Autowired
    private AppointmentService appointments;

    @Test
    void aRequestNotAnsweredWithinADayExpiresWithAFullRefund() throws Exception {
        Person patient = patient("Meera Iyer");
        Person doctor = doctor(false);
        Map<String, Object> booked = book(patient, booking(doctor, today().plusDays(3), "10:00", "in-person", "upi"));
        String id = (String) booked.get("id");
        String code = (String) booked.get("code");
        String fresh = (String) book(patient, booking(doctor, today().plusDays(3), "11:00", "in-person", "upi")).get("id");

        bookedAt(id, Instant.now().minus(Duration.ofHours(23)));
        assertThat(run(doctor)).isEqualTo(new Result(0, 0, 0));

        bookedAt(id, Instant.now().minus(Duration.ofHours(24).plusMinutes(1)));
        assertThat(run(doctor)).isEqualTo(new Result(1, 0, 0));
        assertThat(row(id)).containsEntry("status", "cancelled").containsEntry("cancelled_by", "system")
                .containsEntry("cancel_reason", "The doctor didn't respond in time.")
                .containsEntry("payment_status", "refunded");
        assertThat(row(fresh)).containsEntry("status", "pending");
        assertThat(jdbc.sql("select status, refund_amount from payments where appointment_id = :id")
                .param("id", id).query().singleRow())
                .containsEntry("status", "refunded").containsEntry("refund_amount", 549);
        List<Map<String, Object>> history = events(id);
        assertThat(history.subList(history.size() - 2, history.size())).containsExactly(
                Map.of("type", "cancelled", "actor", "system", "note", "The doctor didn't respond in time."),
                Map.of("type", "refund", "actor", "system", "note", "Simulated refund of ₹549"));
        assertThat(jdbc.sql("select count(*) from reminders where appointment_id = :id").param("id", id)
                .query(Integer.class).single()).isZero();

        Map<String, Object> told = notifications(patient).getLast();
        assertThat(told).containsEntry("type", "appointment").containsEntry("title", "Request expired")
                .containsEntry("priority", "high");
        assertThat((String) told.get("body")).startsWith(doctor.name() + " didn't respond to your request for ")
                .contains("(" + code + ")").contains("A full simulated refund of ₹549 was issued.")
                .endsWith("Please book another time.");
        assertThat((String) told.get("body_hi")).contains("सिम्युलेटेड रिफ़ंड");
        assertThat(notifications(doctor).getLast()).containsEntry("type", "request")
                .containsEntry("title", "Request expired").containsEntry("priority", "normal")
                .containsEntry("body", patient.name() + " · " + SlotText.of(today().plusDays(3),
                        LocalTime.of(10, 0)).en() + " (" + code + ") wasn't answered in time.");
        assertThat(activity("Appointment " + code)).anySatisfy(entry -> assertThat(entry)
                .containsEntry("action", "appointment.expired").containsEntry("actor_id", "system"));

        // Nothing is left to do, so a second run changes nothing.
        assertThat(run(doctor)).isEqualTo(new Result(0, 0, 0));
    }

    @Test
    void aRequestWhoseTimeHasComeExpiresAndTheDoctorCanNoLongerAcceptALateOne() throws Exception {
        Person patient = patient("Ravi Kumar");
        Person doctor = doctor(false);
        String started = insertAppointment(patient, doctor, Instant.now().minus(Duration.ofMinutes(5)), "pending", "pay-later");
        String overdue = insertAppointment(patient, doctor, Instant.now().plus(Duration.ofDays(2)), "pending", "paid");
        bookedAt(overdue, Instant.now().minus(Duration.ofHours(25)));

        postAs(doctor.token(), "/api/doctor/appointments/" + overdue + "/accept", null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("not-active"))
                .andExpect(jsonPath("$.error.message.en").value(
                        "This request wasn't answered within 24 hours, so it has expired."));

        assertThat(run(doctor)).isEqualTo(new Result(2, 0, 0));
        assertThat(row(started)).containsEntry("status", "cancelled").containsEntry("payment_status", "pay-later");
        // Nothing was paid online for either, so neither notice mentions a refund.
        assertThat(notifications(patient)).hasSize(2).allSatisfy(n -> assertThat((String) n.get("body"))
                .doesNotContain("refund").endsWith("Please book another time."));
    }

    @Test
    void aRequestTheDoctorAnsweredIsLeftAlone() throws Exception {
        Person patient = patient("Sara Thomas");
        Person doctor = doctor(false);
        String id = (String) book(patient, booking(doctor, today().plusDays(2), "09:00", "in-person", "upi")).get("id");
        postAs(doctor.token(), "/api/doctor/appointments/" + id + "/accept", null).andExpect(status().isOk());
        bookedAt(id, Instant.now().minus(Duration.ofDays(2)));

        assertThat(run(doctor)).isEqualTo(new Result(0, 0, 0));
        assertThat(row(id)).containsEntry("status", "confirmed");
        // Called directly, as a run that picked it before the doctor answered would: it re-checks and does nothing.
        assertThat(appointments.expireRequest(id)).isFalse();
    }

    @Test
    void aConfirmedVisitNobodyCompletedIsMarkedMissedADayAfterItEnds() {
        Person patient = patient("Anil Joshi");
        Person doctor = doctor(true);
        String missed = insertAppointment(patient, doctor, Instant.now().minus(Duration.ofHours(25)), "confirmed", "paid");
        String recent = insertAppointment(patient, doctor, Instant.now().minus(Duration.ofHours(23)), "confirmed", "paid");
        String code = (String) row(missed).get("code");

        assertThat(run(doctor)).isEqualTo(new Result(0, 1, 0));
        assertThat(row(missed)).containsEntry("status", "no-show").containsEntry("payment_status", "paid");
        assertThat(row(recent)).containsEntry("status", "confirmed");
        assertThat(events(missed).getLast())
                .isEqualTo(Map.of("type", "no-show", "actor", "system", "note", "Marked as missed"));
        assertThat(notifications(patient).getLast()).containsEntry("title", "Missed appointment")
                .containsEntry("body", "Your appointment " + code + " was marked as missed. You can book a new time any time.");
        assertThat(notifications(doctor).getLast()).containsEntry("title", "Visit marked as missed");
        assertThat((String) notifications(doctor).getLast().get("body"))
                .endsWith("(" + code + ") wasn't marked complete within 24 hours.");
        assertThat(activity("Appointment " + code)).anySatisfy(entry -> assertThat(entry)
                .containsEntry("action", "appointment.no-show").containsEntry("actor_id", "system"));
        assertThat(run(doctor)).isEqualTo(new Result(0, 0, 0));
    }

    @Test
    void aReminderIsShownOnceAtTheTimeThePatientChose() {
        Person patient = patient("Divya Nair");
        String child = familyMember(patient, "Ishaan Nair");
        Person doctor = doctor(true);
        Instant longAgo = Instant.now().minus(Duration.ofDays(3));
        String due = insertAppointment(patient, doctor, Instant.now().plus(Duration.ofMinutes(50)), "confirmed", "paid");
        remindBefore(due, 60, longAgo);
        String video = insertAppointment(patient, doctor, Instant.now().plus(Duration.ofHours(20)), "confirmed", "paid");
        remindBefore(video, 1440, longAgo);
        jdbc.sql("update appointments set mode = 'video', member_id = :member, patient_name = 'Ishaan Nair' where id = :id")
                .param("member", child).param("id", video).update();
        String later = insertAppointment(patient, doctor, Instant.now().plus(Duration.ofHours(3)), "confirmed", "paid");
        remindBefore(later, 60, longAgo);
        String none = insertAppointment(patient, doctor, Instant.now().plus(Duration.ofHours(6)), "confirmed", "paid");
        // Booked after its reminder time had passed: the patient has just seen the booking.
        String bookedLate = insertAppointment(patient, doctor, Instant.now().plus(Duration.ofMinutes(20)), "confirmed", "paid");
        remindBefore(bookedLate, 60, Instant.now().minus(Duration.ofMinutes(5)));
        String request = insertAppointment(patient, doctor, Instant.now().plus(Duration.ofMinutes(90)), "pending", "paid");
        remindBefore(request, 120, Instant.now().minus(Duration.ofHours(2)));

        assertThat(run(doctor)).isEqualTo(new Result(0, 0, 2));
        assertThat(events(due).getLast())
                .isEqualTo(Map.of("type", "reminder", "actor", "system", "note", "In-app reminder shown"));
        for (String quiet : List.of(later, none, bookedLate, request)) {
            assertThat(events(quiet)).noneSatisfy(e -> assertThat(e.get("type")).isEqualTo("reminder"));
        }
        List<Map<String, Object>> told = notifications(patient);
        assertThat(told).hasSize(2).allSatisfy(n -> assertThat(n)
                .containsEntry("type", "reminder").containsEntry("title", "Appointment reminder"));
        String hospital = jdbc.sql("select name from hospitals where id = 'h1'").query(String.class).single();
        assertThat(told).extracting(n -> (String) n.get("body")).anySatisfy(body -> assertThat(body)
                .startsWith(doctor.name() + " · ").endsWith(". At " + hospital + "."));
        assertThat(told).extracting(n -> (String) n.get("body")).anySatisfy(body -> assertThat(body)
                .contains(" · for Ishaan Nair.").endsWith("You can join the video call from 10 minutes before."));

        // One reminder per reminder time...
        assertThat(run(doctor)).isEqualTo(new Result(0, 0, 0));
        // ...and none again after the visit is moved, as the patient has just seen it.
        jdbc.sql("insert into appointment_events (appointment_id, at, type, actor, note) values (:id, now(), 'rescheduled', 'doctor', 'Moved')")
                .param("id", later).update();
        remindBefore(later, 240, longAgo);
        assertThat(run(doctor)).isEqualTo(new Result(0, 0, 0));
    }

    @Test
    void timersTouchOnlyTheDoctorsTheyAreGiven() {
        Person patient = patient("Kiran Shah");
        Person mine = doctor(true);
        Person other = doctor(true);
        String visit = insertAppointment(patient, other, Instant.now().minus(Duration.ofHours(30)), "confirmed", "paid");

        assertThat(timers.run(List.of(mine.id()))).isEqualTo(new Result(0, 0, 0));
        assertThat(timers.run(List.of())).isEqualTo(new Result(0, 0, 0));
        assertThat(row(visit)).containsEntry("status", "confirmed");
        assertThat(run(other)).isEqualTo(new Result(0, 1, 0));
    }

    private Result run(Person doctor) {
        return timers.run(List.of(doctor.id()));
    }

    private void remindBefore(String id, int minutes, Instant bookedAt) {
        jdbc.sql("update appointments set reminder_minutes_before = :minutes, created_at = :at where id = :id")
                .param("minutes", minutes).param("at", Timestamp.from(bookedAt)).param("id", id).update();
    }
}

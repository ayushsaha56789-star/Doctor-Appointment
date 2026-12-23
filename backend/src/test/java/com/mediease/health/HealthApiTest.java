package com.mediease.health;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.mediease.common.time.ClinicTime;
import com.mediease.patient.TestPatients;
import com.mediease.patient.TestPatients.TestPatient;
import com.mediease.support.IntegrationTest;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** Health reminders, medicine reminders and the dose log (phase B6). */
class HealthApiTest extends IntegrationTest {

    @Autowired
    private AppointmentReminders appointmentReminders;

    @AfterEach
    void cleanUp() {
        TestPatients.cleanUp(jdbc);
    }

    // ---- Health reminders ---------------------------------------------------------------------

    @Test
    void remindersAreAddedCompletedAndReopened() throws Exception {
        TestPatient me = TestPatients.create(jdbc);
        LocalDate today = today();
        send(post("/api/patient/reminders"), me, reminder("Flu shot", today.minusDays(1), "none"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.date").value("Pick today or a later date."));
        send(post("/api/patient/reminders"), me, reminder("Flu shot", today, "daily"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.repeat").exists());

        String once = id(send(post("/api/patient/reminders"), me, reminder("Flu shot", today.plusDays(3), "none"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id", startsWith("rm-")))
                .andExpect(jsonPath("$.time").value("09:30"))
                .andExpect(jsonPath("$.done").value(false)));
        String weekly = id(send(post("/api/patient/reminders"), me,
                reminder("BP check", today.plusDays(1), "weekly").replace("\"09:30\"", "null")));

        send(post("/api/patient/reminders/" + weekly + "/complete"), me, null)
                .andExpect(jsonPath("$.date").value(today.plusDays(8).toString()))
                .andExpect(jsonPath("$.done").value(false))
                .andExpect(jsonPath("$.time").doesNotExist());
        send(post("/api/patient/reminders/" + once + "/complete"), me, null).andExpect(jsonPath("$.done").value(true));
        send(post("/api/patient/reminders/" + once + "/complete"), me, null)
                .andExpect(jsonPath("$.date").value(today.plusDays(3).toString()));

        // Open ones first, then by date.
        send(get("/api/patient/reminders"), me, null)
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].id").value(weekly))
                .andExpect(jsonPath("$[1].id").value(once));
        send(post("/api/patient/reminders/" + once + "/reopen"), me, null).andExpect(jsonPath("$.done").value(false));

        send(put("/api/patient/reminders/" + once), me,
                reminder("Flu shot (clinic)", today.plusDays(4), "yearly").replace("\"version\": null", "\"version\": 0"))
                .andExpect(status().isConflict());
        send(put("/api/patient/reminders/" + once), me, reminder("Flu shot (clinic)", today.plusDays(4), "yearly"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Flu shot (clinic)"))
                .andExpect(jsonPath("$.repeat").value("yearly"));

        TestPatient other = TestPatients.create(jdbc);
        send(get("/api/patient/reminders/" + once), other, null).andExpect(status().isNotFound());
        send(delete("/api/patient/reminders/" + once), me, null).andExpect(status().isNoContent());
        send(delete("/api/patient/reminders/" + once), me, null).andExpect(status().isNotFound());
    }

    @Test
    void bookingsKeepTheirOwnReminders() throws Exception {
        TestPatient me = TestPatients.create(jdbc);
        String visit = TestPatients.visit(jdbc, me.id());
        LocalDate day = today().plusDays(5);

        appointmentReminders.booked(me.id(), null, visit, "Visit with Dr. Ananya Rao", day, LocalTime.of(10, 30), "Booking ME-TEST1");
        send(get("/api/patient/reminders"), me, null)
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].type").value("appointment"))
                .andExpect(jsonPath("$[0].appointmentId").value(visit))
                .andExpect(jsonPath("$[0].time").value("10:30"));

        appointmentReminders.moved(visit, day.plusDays(1), LocalTime.of(11, 0));
        appointmentReminders.completed(visit);
        appointmentReminders.followUp(me.id(), null, visit, "Follow-up with Dr. Ananya Rao", day.plusDays(30), "Suggested after visit");
        appointmentReminders.followUp(me.id(), null, visit, "Follow-up with Dr. Ananya Rao", day.plusDays(20), "Suggested after visit");
        send(get("/api/patient/reminders"), me, null)
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].type").value("follow-up"))
                .andExpect(jsonPath("$[0].date").value(day.plusDays(20).toString()))
                .andExpect(jsonPath("$[0].time").doesNotExist())
                .andExpect(jsonPath("$[1].type").value("appointment"))
                .andExpect(jsonPath("$[1].date").value(day.plusDays(1).toString()))
                .andExpect(jsonPath("$[1].time").value("11:00"))
                .andExpect(jsonPath("$[1].done").value(true));

        appointmentReminders.cancelled(visit);
        send(get("/api/patient/reminders"), me, null).andExpect(jsonPath("$", hasSize(0)));
    }

    // ---- Medicines ----------------------------------------------------------------------------

    @Test
    void medicinesAreKeptAsEntered() throws Exception {
        TestPatient me = TestPatients.create(jdbc);
        LocalDate today = today();
        String id = id(send(post("/api/patient/medicines"), me, medicine(today, "[\"21:00\", \"08:00\", \" 08:00 \"]",
                "[\"SUN\", \"mon\", \"tue\", \"wed\", \"thu\", \"fri\", \"sat\"]"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id", startsWith("med-")))
                .andExpect(jsonPath("$.medicine").value("Metformin 500 mg"))
                .andExpect(jsonPath("$.times", hasSize(2)))
                .andExpect(jsonPath("$.times[0]").value("08:00"))
                .andExpect(jsonPath("$.times[1]").value("21:00"))
                .andExpect(jsonPath("$.days", hasSize(0)))
                .andExpect(jsonPath("$.active").value(true))
                .andExpect(jsonPath("$.log", hasSize(0)))
                .andExpect(jsonPath("$.version").value(0)));

        send(post("/api/patient/medicines"), me, medicine(today, "[\"25:00\"]", "[\"funday\"]"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields['times[0]']").exists())
                .andExpect(jsonPath("$.error.fields['days[0]']").exists());
        send(post("/api/patient/medicines"), me, medicine(today, "[]", "[]"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.times").exists());
        send(post("/api/patient/medicines"), me, medicine(today, "[\"08:00\"]", "[]")
                        .replace("\"endDate\": null", "\"endDate\": \"" + today.minusDays(1) + "\""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.endDate").exists());

        // Pausing it, from a stale version and then the current one.
        String paused = medicine(today, "[\"08:00\"]", "[\"mon\", \"thu\"]").replace("\"active\": null", "\"active\": false");
        send(put("/api/patient/medicines/" + id), me, paused.replace("\"version\": null", "\"version\": 7"))
                .andExpect(status().isConflict());
        send(put("/api/patient/medicines/" + id), me, paused.replace("\"version\": null", "\"version\": 0"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(false))
                .andExpect(jsonPath("$.days[0]").value("mon"))
                .andExpect(jsonPath("$.version").value(1));
        send(get("/api/patient/medicines/doses"), me, null).andExpect(jsonPath("$", hasSize(0)));

        TestPatient other = TestPatients.create(jdbc);
        send(get("/api/patient/medicines/" + id), other, null).andExpect(status().isNotFound());
        send(delete("/api/patient/medicines/" + id), me, null).andExpect(status().isNoContent());
        send(get("/api/patient/medicines/" + id), me, null)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.message.en").value("This medicine reminder was not found."));
    }

    @Test
    void dosesAreListedMarkedAndCounted() throws Exception {
        TestPatient me = TestPatients.create(jdbc);
        LocalDate today = today();
        // 00:00 is always due by now, so every day of the window has one due dose.
        String id = id(send(post("/api/patient/medicines"), me, medicine(today.minusDays(5), "[\"00:00\"]", "[]")));
        String yesterday = today.minusDays(1).toString();

        send(get("/api/patient/medicines/doses"), me, null)
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].medicineId").value(id))
                .andExpect(jsonPath("$[0].date").value(today.toString()))
                .andExpect(jsonPath("$[0].status").value("due"));
        send(get("/api/patient/medicines/doses?date=" + today.plusDays(1)), me, null)
                .andExpect(jsonPath("$[0].status").value("upcoming"));
        send(get("/api/patient/medicines/doses?date=" + today.minusDays(6)), me, null)
                .andExpect(jsonPath("$", hasSize(0)));

        send(put("/api/patient/medicines/" + id + "/doses/" + yesterday + "/00:00"), me, "{\"status\": \"skipped\"}")
                .andExpect(status().isOk());
        send(put("/api/patient/medicines/" + id + "/doses/" + yesterday + "/00:00"), me, "{\"status\": \"taken\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.log", hasSize(1)))
                .andExpect(jsonPath("$.log[0].date").value(yesterday))
                .andExpect(jsonPath("$.log[0].status").value("taken"));
        send(get("/api/patient/medicines/doses?date=" + yesterday), me, null)
                .andExpect(jsonPath("$[0].status").value("taken"))
                .andExpect(jsonPath("$[0].at").exists());

        send(put("/api/patient/medicines/" + id + "/doses/" + today.plusDays(1) + "/00:00"), me, "{\"status\": \"taken\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.date").value("You can mark doses up to today."));
        send(put("/api/patient/medicines/" + id + "/doses/" + today.minusDays(9) + "/00:00"), me, "{\"status\": \"taken\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.date").exists());
        send(put("/api/patient/medicines/" + id + "/doses/" + yesterday + "/09:15"), me, "{\"status\": \"taken\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.time").exists());
        send(put("/api/patient/medicines/" + id + "/doses/" + yesterday + "/00:00"), me, "{\"status\": \"maybe\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.status").exists());
        send(put("/api/patient/medicines/" + id + "/doses/yesterday/00:00"), me, "{\"status\": \"taken\"}")
                .andExpect(status().isBadRequest());

        // Three days: yesterday taken, the day before and today missed so far.
        send(get("/api/patient/medicines/adherence?days=3"), me, null)
                .andExpect(jsonPath("$.days").value(3))
                .andExpect(jsonPath("$.taken").value(1))
                .andExpect(jsonPath("$.total").value(3))
                .andExpect(jsonPath("$.percent").value(33));
        send(get("/api/patient/medicines/adherence?days=91"), me, null)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.days").exists());

        send(delete("/api/patient/medicines/" + id + "/doses/" + yesterday + "/00:00"), me, null)
                .andExpect(status().isNoContent());
        send(get("/api/patient/medicines/adherence?days=3"), me, null)
                .andExpect(jsonPath("$.taken").value(0))
                .andExpect(jsonPath("$.percent").value(0));

        TestPatient other = TestPatients.create(jdbc);
        send(get("/api/patient/medicines/adherence"), other, null)
                .andExpect(jsonPath("$.days").value(7))
                .andExpect(jsonPath("$.total").value(0))
                .andExpect(jsonPath("$.percent").doesNotExist());
    }

    @Test
    void prescriptionsBecomeRemindersExactlyAsWritten() throws Exception {
        TestPatient me = TestPatients.create(jdbc);
        String kid = TestPatients.member(jdbc, me.id(), "Kabir");
        String rx = TestPatients.prescription(jdbc, me.id(), kid, """
                [{"name": "Amoxicillin 250 mg", "dosage": "5 ml", "frequency": "1-0-1", "timing": "after-food",
                  "durationDays": 5, "instructions": "Finish the course"},
                 {"name": "Paracetamol 250 mg", "dosage": "5 ml", "frequency": "SOS", "timing": "when needed"},
                 {"name": " ", "dosage": "", "frequency": "0-0-0", "timing": "any"}]""");
        LocalDate today = today();

        String body = send(post("/api/patient/medicines/from-prescription"), me, "{\"prescriptionId\": \"" + rx + "\"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$", hasSize(2)))
                .andReturn().getResponse().getContentAsString();
        List<Map<String, Object>> made = JsonPath.read(body, "$");
        Map<String, Object> amoxicillin = made.stream().filter(m -> m.get("medicine").equals("Amoxicillin 250 mg")).findFirst().orElseThrow();
        assertThat(amoxicillin).containsEntry("times", List.of("08:00", "21:00")).containsEntry("timing", "after-food")
                .containsEntry("startDate", today.toString()).containsEntry("endDate", today.plusDays(4).toString())
                .containsEntry("memberId", kid).containsEntry("prescriptionId", rx)
                .containsEntry("instructions", "Finish the course");
        Map<String, Object> paracetamol = made.stream().filter(m -> m.get("medicine").equals("Paracetamol 250 mg")).findFirst().orElseThrow();
        assertThat(paracetamol).containsEntry("times", List.of("08:00")).containsEntry("timing", "any")
                .doesNotContainKey("endDate");

        send(post("/api/patient/medicines/from-prescription"), me, "{\"prescriptionId\": \"" + rx + "\"}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.message.en").value("Reminders for this prescription are already on your list."));
        send(get("/api/patient/medicines?memberId=" + kid), me, null).andExpect(jsonPath("$", hasSize(2)));
        send(get("/api/patient/medicines?memberId=self"), me, null).andExpect(jsonPath("$", hasSize(0)));

        TestPatient other = TestPatients.create(jdbc);
        send(post("/api/patient/medicines/from-prescription"), other, "{\"prescriptionId\": \"" + rx + "\"}")
                .andExpect(status().isNotFound());
        send(post("/api/patient/medicines/from-prescription"), other, "{\"prescriptionId\": \"\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.prescriptionId").exists());
    }

    @Test
    void frequenciesGiveTheAppsDoseTimes() {
        assertThat(MedicineService.timesFor("1-0-1")).containsExactly("08:00", "21:00");
        assertThat(MedicineService.timesFor("1-1-1")).containsExactly("08:00", "14:00", "21:00");
        assertThat(MedicineService.timesFor("0-0-1")).containsExactly("21:00");
        assertThat(MedicineService.timesFor("½-0-1")).containsExactly("08:00", "21:00");
        assertThat(MedicineService.timesFor("1/2-0-0")).containsExactly("08:00");
        assertThat(MedicineService.timesFor("0.5-0-0")).containsExactly("08:00");
        assertThat(MedicineService.timesFor("0-0-0")).containsExactly("08:00");
        assertThat(MedicineService.timesFor("twice daily")).containsExactly("08:00");
        assertThat(MedicineService.timesFor(null)).containsExactly("08:00");
    }

    // ---- Helpers ------------------------------------------------------------------------------

    private ResultActions send(MockHttpServletRequestBuilder request, TestPatient as, String body) throws Exception {
        request.header(HttpHeaders.AUTHORIZATION, bearer(token(as.userId(), "patient")));
        if (body != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(body);
        }
        return mvc.perform(request);
    }

    private static String reminder(String title, LocalDate date, String repeat) {
        return """
                {"type": "vaccination", "title": "%s", "date": "%s", "time": "09:30", "notes": " ", "repeat": "%s",
                 "version": null}""".formatted(title, date, repeat);
    }

    private static String medicine(LocalDate start, String times, String days) {
        return """
                {"medicine": " Metformin 500 mg ", "dosage": "1 tablet", "timing": "after-food", "times": %s,
                 "days": %s, "startDate": "%s", "endDate": null, "instructions": "", "active": null, "version": null}"""
                .formatted(times, days, start);
    }

    private static String id(ResultActions result) throws Exception {
        return JsonPath.read(result.andReturn().getResponse().getContentAsString(), "$.id");
    }

    private static LocalDate today() {
        return LocalDate.now(ClinicTime.INDIA);
    }
}

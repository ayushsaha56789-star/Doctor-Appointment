package com.mediease.clinical;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.mediease.support.ClinicTest;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

class ConsultationApiTest extends ClinicTest {

    private static final Duration DAY = Duration.ofDays(1);

    @Test
    void notesAreSavedAndThePrivateNoteStaysWithTheDoctor() throws Exception {
        Person doctor = doctor(false);
        Person patient = patient("Asha Verma");
        String visit = insertAppointment(patient, doctor, Instant.now().minus(DAY.multipliedBy(2)), "completed", "paid");

        putAs(doctor.token(), "/api/doctor/consultations/" + visit + "/note", note("Fever for three days", null))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.editable").value(true))
                .andExpect(jsonPath("$.visit.id").value(visit))
                .andExpect(jsonPath("$.note.chiefComplaint").value("Fever for three days"))
                .andExpect(jsonPath("$.note.vitals.bp").value("120/80"))
                .andExpect(jsonPath("$.note.vitals.pulse").value(72))
                .andExpect(jsonPath("$.note.privateNote").value("Anxious about work"))
                .andExpect(jsonPath("$.note.version").value(0))
                .andExpect(jsonPath("$.prescription").doesNotExist());

        getAs(patient.token(), "/api/patient/visits/" + visit + "/summary")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.doctorName").value(doctor.name()))
                .andExpect(jsonPath("$.note.chiefComplaint").value("Fever for three days"))
                .andExpect(jsonPath("$.note.plan").value("Rest and fluids"))
                .andExpect(jsonPath("$.note.privateNote").doesNotExist());

        putAs(doctor.token(), "/api/doctor/consultations/" + visit + "/note", note("Fever, better today", 0L))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.note.chiefComplaint").value("Fever, better today"))
                .andExpect(jsonPath("$.note.version").value(1));
        putAs(doctor.token(), "/api/doctor/consultations/" + visit + "/note", note("A stale save", 0L))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("conflict"));

        getAs(doctor.token(), "/api/doctor/consultations/" + visit)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.note.chiefComplaint").value("Fever, better today"))
                .andExpect(jsonPath("$.note.privateNote").value("Anxious about work"));
        getAs(patient("Someone Else").token(), "/api/patient/visits/" + visit + "/summary")
                .andExpect(status().isNotFound());
    }

    @Test
    void notesAreChecked() throws Exception {
        Person doctor = doctor(false);
        Person patient = patient("Ravi Menon");
        String visit = insertAppointment(patient, doctor, Instant.now().minus(DAY), "completed", "paid");

        Map<String, Object> body = note(" ", null);
        body.put("vitals", Map.of("bp", "1208", "pulse", 400));
        putAs(doctor.token(), "/api/doctor/consultations/" + visit + "/note", body)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.chiefComplaint").exists())
                .andExpect(jsonPath("$.error.fields['vitals.bp']").value("Enter BP like 120/80."))
                .andExpect(jsonPath("$.error.fields['vitals.pulse']").exists());
    }

    @Test
    void onlyTheDoctorsConfirmedOrCompletedVisitsCanBeWritten() throws Exception {
        Person doctor = doctor(false);
        Person patient = patient("Neha Kapoor");
        String requested = insertAppointment(patient, doctor, Instant.now().plus(DAY), "pending", "paid");
        String completed = insertAppointment(patient, doctor, Instant.now().minus(DAY), "completed", "paid");

        putAs(doctor.token(), "/api/doctor/consultations/" + requested + "/note", note("Cough", null))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("not-active"));
        putAs(doctor.token(), "/api/doctor/consultations/" + requested + "/prescription", prescription("Cold", null, null))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("not-active"));
        getAs(doctor.token(), "/api/doctor/consultations/" + requested)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.editable").value(false));

        Person other = doctor(false);
        getAs(other.token(), "/api/doctor/consultations/" + completed).andExpect(status().isNotFound());
        putAs(other.token(), "/api/doctor/consultations/" + completed + "/note", note("Cough", null))
                .andExpect(status().isNotFound());
        getAs(patient.token(), "/api/doctor/consultations/" + completed).andExpect(status().isForbidden());
    }

    @Test
    void theFirstPrescriptionIsFiledAndThePatientIsTold() throws Exception {
        Person doctor = doctor(false);
        Person patient = patient("Farah Khan");
        String visit = insertAppointment(patient, doctor, Instant.now().minus(DAY), "completed", "paid");
        String code = (String) row(visit).get("code");
        LocalDate followUp = today().plusDays(7);

        Map<String, Object> saved = read(putAs(doctor.token(), "/api/doctor/consultations/" + visit + "/prescription",
                prescription("Viral fever", followUp, null))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.prescription.date").value(today().toString()))
                .andExpect(jsonPath("$.prescription.code").value(code))
                .andExpect(jsonPath("$.prescription.doctorName").value(doctor.name()))
                .andExpect(jsonPath("$.prescription.medicines[0].name").value("Paracetamol 650"))
                .andExpect(jsonPath("$.prescription.medicines[0].timing").value("after-food"))
                .andExpect(jsonPath("$.prescription.advice", hasSize(2)))
                .andExpect(jsonPath("$.prescription.advice[0]").value("Rest at home"))
                .andExpect(jsonPath("$.prescription.tests[0]").value("CBC"))
                .andExpect(jsonPath("$.prescription.followUpDate").value(followUp.toString()))
                .andExpect(jsonPath("$.visit.followUpDate").value(followUp.toString()))
                .andExpect(jsonPath("$.prescription.version").value(0))
                .andReturn());
        @SuppressWarnings("unchecked")
        String rxId = (String) ((Map<String, Object>) saved.get("prescription")).get("id");

        assertThat(events(visit)).anySatisfy(e -> {
            assertThat(e.get("type")).isEqualTo("prescription");
            assertThat(e.get("actor")).isEqualTo("doctor");
        });
        Map<String, Object> record = jdbc.sql("""
                        select id, title, type, source, notes, doctor_name from medical_records
                         where appointment_id = :id""")
                .param("id", visit).query().singleRow();
        assertThat(record.get("title")).isEqualTo("Prescription · " + doctor.name());
        assertThat(record.get("type")).isEqualTo("prescription");
        assertThat(record.get("source")).isEqualTo("generated");
        assertThat(record.get("notes")).isEqualTo("Viral fever");
        assertThat(jdbc.sql("select count(*) from record_shares where record_id = :r and doctor_id = :d")
                .param("r", record.get("id")).param("d", doctor.id()).query(Integer.class).single()).isEqualTo(1);

        List<Map<String, Object>> told = notifications(patient);
        assertThat(told).anySatisfy(n -> {
            assertThat(n.get("type")).isEqualTo("prescription");
            assertThat(n.get("title")).isEqualTo("New prescription");
            assertThat(n.get("body")).isEqualTo(doctor.name() + " added a prescription for Farah Khan. It's in your records.");
            assertThat(n.get("link")).isEqualTo("/patient/appointments/" + visit);
        });
        assertThat(told).anySatisfy(n -> {
            assertThat(n.get("type")).isEqualTo("reminder");
            assertThat(n.get("title")).isEqualTo("Follow-up suggested");
            assertThat(n.get("link")).isEqualTo("/patient/book/" + doctor.id() + "?followUpOf=" + visit);
        });
        Map<String, Object> reminder = jdbc.sql("""
                        select title, date, notes from reminders where appointment_id = :id and type = 'follow-up'""")
                .param("id", visit).query().singleRow();
        assertThat(reminder.get("title")).isEqualTo("Follow-up with " + doctor.name());
        assertThat(reminder.get("date").toString()).isEqualTo(followUp.toString());
        assertThat(reminder.get("notes")).isEqualTo("Suggested after visit " + code);
        assertThat(activity("Appointment " + code)).anySatisfy(a -> assertThat(a.get("action")).isEqualTo("prescription.created"));

        getAs(patient.token(), "/api/patient/prescriptions")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].id").value(rxId));
        getAs(patient.token(), "/api/patient/prescriptions?memberId=self").andExpect(jsonPath("$", hasSize(1)));
        getAs(patient.token(), "/api/patient/prescriptions/" + rxId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.diagnosis").value("Viral fever"));
        getAs(patient("Not Them").token(), "/api/patient/prescriptions/" + rxId).andExpect(status().isNotFound());
        getAs(patient.token(), "/api/patient/visits/" + visit + "/summary")
                .andExpect(jsonPath("$.prescription.id").value(rxId))
                .andExpect(jsonPath("$.followUpDate").value(followUp.toString()))
                .andExpect(jsonPath("$.note").doesNotExist());

        // A later save replaces it, keeps the record in step and tells no one again.
        putAs(doctor.token(), "/api/doctor/consultations/" + visit + "/prescription",
                prescription("Viral fever, recovering", followUp, 0L))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.prescription.diagnosis").value("Viral fever, recovering"))
                .andExpect(jsonPath("$.prescription.date").value(today().toString()))
                .andExpect(jsonPath("$.prescription.version").value(1));
        assertThat(notifications(patient)).hasSize(told.size());
        assertThat(jdbc.sql("select notes from medical_records where appointment_id = :id")
                .param("id", visit).query(String.class).single()).isEqualTo("Viral fever, recovering");
        assertThat(activity("Appointment " + code)).anySatisfy(a -> assertThat(a.get("action")).isEqualTo("prescription.updated"));
        assertThat(events(visit).stream().filter(e -> "prescription".equals(e.get("type")))).hasSize(1);
        putAs(doctor.token(), "/api/doctor/consultations/" + visit + "/prescription", prescription("Stale", followUp, 0L))
                .andExpect(status().isConflict());
    }

    @Test
    void prescriptionsAreChecked() throws Exception {
        Person doctor = doctor(false);
        Person patient = patient("Imran Sheikh");
        String visit = insertAppointment(patient, doctor, Instant.now().minus(DAY), "completed", "paid");
        String url = "/api/doctor/consultations/" + visit + "/prescription";

        Map<String, Object> empty = prescription("Cold", null, null);
        empty.put("medicines", List.of());
        empty.put("advice", List.of(" ", "-"));
        putAs(doctor.token(), url, empty)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.medicines").value("Add at least one medicine or one line of advice."));

        Map<String, Object> noDays = prescription("Cold", null, null);
        noDays.put("medicines", List.of(Map.of("name", "Cetirizine", "dosage", "10 mg", "frequency", "Once a day")));
        putAs(doctor.token(), url, noDays)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields['medicines[0].durationDays']").exists());

        putAs(doctor.token(), url, prescription("Cold", today(), null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.followUpDate").value("Pick a date after today."));
        putAs(doctor.token(), url, prescription("Cold", today().plusDays(366), null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.followUpDate").value("Pick a date within the next year."));

        Map<String, Object> longAdvice = prescription("Cold", null, null);
        longAdvice.put("advice", List.of("a".repeat(800), "b".repeat(800)));
        putAs(doctor.token(), url, longAdvice)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.advice").exists());

        assertThat(jdbc.sql("select count(*) from prescriptions where appointment_id = :id")
                .param("id", visit).query(Integer.class).single()).isZero();
    }

    @Test
    void followUpsAreSuggestedAndListedByState() throws Exception {
        Person doctor = doctor(false);
        Person patient = patient("Lakshmi Pillai");
        String unset = insertAppointment(patient, doctor, Instant.now().minus(DAY.multipliedBy(3)), "completed", "paid");
        String suggested = insertAppointment(patient, doctor, Instant.now().minus(DAY.multipliedBy(5)), "completed", "paid");
        String overdue = insertAppointment(patient, doctor, Instant.now().minus(DAY.multipliedBy(20)), "completed", "paid");
        jdbc.sql("update appointments set follow_up_date = :d where id = :id")
                .param("d", today().minusDays(2)).param("id", overdue).update();
        String origin = insertAppointment(patient, doctor, Instant.now().minus(DAY.multipliedBy(10)), "completed", "paid");
        String booking = insertAppointment(patient, doctor, Instant.now().plus(DAY.multipliedBy(4)), "pending", "paid");
        jdbc.sql("update appointments set follow_up_of = :o where id = :id").param("o", origin).param("id", booking).update();
        String old = insertAppointment(patient, doctor, Instant.now().minus(DAY.multipliedBy(90)), "completed", "paid");

        LocalDate due = today().plusDays(10);
        putAs(doctor.token(), "/api/doctor/follow-ups/" + suggested, Map.of("date", due.toString()))
                .andExpect(status().isNoContent());
        putAs(doctor.token(), "/api/doctor/follow-ups/" + suggested, Map.of("date", due.toString()))
                .andExpect(status().isNoContent());
        assertThat(notifications(patient).stream().filter(n -> "Follow-up suggested".equals(n.get("title")))).hasSize(1);
        assertThat(notifications(patient).getFirst().get("body"))
                .isEqualTo(doctor.name() + " suggested a follow-up around "
                        + java.time.format.DateTimeFormatter.ofPattern("d MMM yyyy", java.util.Locale.forLanguageTag("en-IN")).format(due)
                        + ". Book it when you're ready.");

        getAs(doctor.token(), "/api/doctor/follow-ups")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.counts.upcoming").value(1))
                .andExpect(jsonPath("$.counts.overdue").value(1))
                .andExpect(jsonPath("$.counts.booked").value(1))
                .andExpect(jsonPath("$.counts.unset").value(1))
                .andExpect(jsonPath("$.items", hasSize(4)))
                .andExpect(jsonPath("$.items[0].state").value("upcoming"))
                .andExpect(jsonPath("$.items[0].origin.id").value(suggested))
                .andExpect(jsonPath("$.items[0].days").value(10))
                .andExpect(jsonPath("$.items[1].state").value("overdue"))
                .andExpect(jsonPath("$.items[1].origin.id").value(overdue))
                .andExpect(jsonPath("$.items[1].days").value(-2))
                .andExpect(jsonPath("$.items[2].state").value("booked"))
                .andExpect(jsonPath("$.items[2].origin.id").value(origin))
                .andExpect(jsonPath("$.items[2].booking.id").value(booking))
                .andExpect(jsonPath("$.items[3].state").value("unset"))
                .andExpect(jsonPath("$.items[3].origin.id").value(unset));
        getAs(doctor.token(), "/api/doctor/follow-ups?state=overdue")
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].origin.id").value(overdue))
                .andExpect(jsonPath("$.counts.unset").value(1));
        getAs(doctor.token(), "/api/doctor/follow-ups?state=soon")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.state").exists());
        assertThat(old).isNotNull();

        putAs(doctor.token(), "/api/doctor/follow-ups/" + booking, Map.of("date", due.toString()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("not-active"));
        putAs(doctor.token(), "/api/doctor/follow-ups/" + unset, Map.of("date", today().toString()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.date").value("Pick a date after today."));
        putAs(doctor.token(), "/api/doctor/follow-ups/" + unset, Map.of())
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.date").exists());
    }

    @Test
    void theDoctorSeesTheirPatientsAndEachOnesHistory() throws Exception {
        Person doctor = doctor(false);
        Person meera = patient("Meera Iyer");
        String kabir = familyMember(meera, "Kabir Iyer");
        Person arjun = patient("Arjun Rao");
        String seen = insertAppointment(meera, doctor, Instant.now().minus(DAY.multipliedBy(3)), "completed", "paid");
        String coming = insertAppointment(meera, doctor, Instant.now().plus(DAY), "confirmed", "paid");
        jdbc.sql("update appointments set member_id = :m, patient_name = 'Kabir Iyer', reason = 'Ear pain' where id = :id")
                .param("m", kabir).param("id", coming).update();
        insertAppointment(arjun, doctor, Instant.now().minus(DAY.multipliedBy(40)), "cancelled", "refunded");
        jdbc.sql("update patients set city = 'Pune', conditions = array['Asthma'] where id = :id")
                .param("id", meera.id()).update();
        putAs(doctor.token(), "/api/doctor/consultations/" + seen + "/note", note("Wheezing at night", null))
                .andExpect(status().isOk());

        String kabirKey = meera.id() + "~" + kabir;
        getAs(doctor.token(), "/api/doctor/patients")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(3))
                .andExpect(jsonPath("$.upcoming").value(1))
                .andExpect(jsonPath("$.recent").value(1))
                .andExpect(jsonPath("$.page").value(0))
                .andExpect(jsonPath("$.size").value(12))
                .andExpect(jsonPath("$.items[0].key").value(meera.id()))
                .andExpect(jsonPath("$.items[0].visits").value(1))
                .andExpect(jsonPath("$.items[0].lastVisit.id").value(seen))
                .andExpect(jsonPath("$.items[0].city").value("Pune"))
                .andExpect(jsonPath("$.items[0].relation").doesNotExist())
                .andExpect(jsonPath("$.items[1].key").value(kabirKey))
                .andExpect(jsonPath("$.items[1].nextVisit.id").value(coming))
                .andExpect(jsonPath("$.items[2].key").value(arjun.id()))
                .andExpect(jsonPath("$.items[2].bookings").value(1))
                .andExpect(jsonPath("$.items[2].visits").value(0));
        getAs(doctor.token(), "/api/doctor/patients?show=family")
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].name").value("Kabir Iyer"))
                .andExpect(jsonPath("$.items[0].relation").value("child"))
                .andExpect(jsonPath("$.items[0].ownerName").value("Meera Iyer"))
                .andExpect(jsonPath("$.items[0].city").value("Pune"))
                .andExpect(jsonPath("$.items[0].medications", hasSize(0)));
        getAs(doctor.token(), "/api/doctor/patients?q=asthma").andExpect(jsonPath("$.total").value(1));
        getAs(doctor.token(), "/api/doctor/patients?q=pain")
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].key").value(kabirKey));
        getAs(doctor.token(), "/api/doctor/patients?sort=name")
                .andExpect(jsonPath("$.items[0].name").value("Arjun Rao"))
                .andExpect(jsonPath("$.items[1].name").value("Kabir Iyer"))
                .andExpect(jsonPath("$.items[2].name").value("Meera Iyer"));
        getAs(doctor.token(), "/api/doctor/patients?sort=next&size=1&page=0")
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].key").value(kabirKey))
                .andExpect(jsonPath("$.total").value(3));
        getAs(doctor.token(), "/api/doctor/patients?sort=age").andExpect(status().isBadRequest());
        getAs(doctor.token(), "/api/doctor/patients?size=500").andExpect(status().isBadRequest());

        getAs(doctor.token(), "/api/doctor/patients/" + meera.id())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.person.name").value("Meera Iyer"))
                .andExpect(jsonPath("$.household", hasSize(2)))
                .andExpect(jsonPath("$.household[0].key").value(meera.id()))
                .andExpect(jsonPath("$.household[1].key").value(kabirKey))
                .andExpect(jsonPath("$.history", hasSize(1)))
                .andExpect(jsonPath("$.history[0].visit.id").value(seen))
                .andExpect(jsonPath("$.history[0].note.chiefComplaint").value("Wheezing at night"));
        getAs(doctor.token(), "/api/doctor/patients/" + meera.id() + "?memberId=" + kabir)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.person.key").value(kabirKey))
                .andExpect(jsonPath("$.history[0].visit.id").value(coming))
                .andExpect(jsonPath("$.history[0].upcoming").value(true));
        getAs(doctor(false).token(), "/api/doctor/patients/" + meera.id()).andExpect(status().isNotFound());
    }

    @Test
    void theDoctorSearchesTheirPrescriptions() throws Exception {
        Person doctor = doctor(false);
        Person first = patient("Sunita Das");
        Person second = patient("Vikram Joshi");
        String a = insertAppointment(first, doctor, Instant.now().minus(DAY.multipliedBy(2)), "completed", "paid");
        String b = insertAppointment(second, doctor, Instant.now().minus(DAY), "completed", "paid");
        putAs(doctor.token(), "/api/doctor/consultations/" + a + "/prescription", prescription("Viral fever", null, null))
                .andExpect(status().isOk());
        Map<String, Object> diabetes = prescription("Type 2 diabetes", null, null);
        diabetes.put("medicines", List.of(Map.of("name", "Metformin 500", "dosage", "1 tablet", "frequency", "Twice a day",
                "durationDays", 30, "timing", "with-food")));
        String rxId = (String) ((Map<?, ?>) read(putAs(doctor.token(), "/api/doctor/consultations/" + b + "/prescription",
                diabetes).andExpect(status().isOk()).andReturn()).get("prescription")).get("id");

        getAs(doctor.token(), "/api/doctor/prescriptions")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.last30").value(2))
                .andExpect(jsonPath("$.patients").value(2))
                .andExpect(jsonPath("$.items", hasSize(2)));
        getAs(doctor.token(), "/api/doctor/prescriptions?q=metformin")
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].id").value(rxId))
                .andExpect(jsonPath("$.items[0].medicines[0].timing").value("with-food"));
        getAs(doctor.token(), "/api/doctor/prescriptions?q=sunita").andExpect(jsonPath("$.total").value(1));
        getAs(doctor.token(), "/api/doctor/prescriptions?from=" + today().plusDays(1)).andExpect(jsonPath("$.total").value(0));
        getAs(doctor.token(), "/api/doctor/prescriptions?from=" + today() + "&to=" + today().minusDays(1))
                .andExpect(status().isBadRequest());
        getAs(doctor.token(), "/api/doctor/prescriptions/" + rxId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.patientName").value("Vikram Joshi"));
        getAs(doctor(false).token(), "/api/doctor/prescriptions/" + rxId).andExpect(status().isNotFound());
    }

    private ResultActions putAs(String token, String url, Map<String, ?> body) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.put(url)
                .header(HttpHeaders.AUTHORIZATION, bearer(token))
                .contentType(MediaType.APPLICATION_JSON)
                .content(jsonMapper.writeValueAsString(body)));
    }

    private static Map<String, Object> note(String complaint, Long version) {
        Map<String, Object> body = new HashMap<>();
        body.put("chiefComplaint", complaint);
        body.put("observations", "Throat red, chest clear");
        body.put("vitals", Map.of("bp", "120/80", "pulse", 72, "tempF", 100.4));
        body.put("plan", "Rest and fluids");
        body.put("privateNote", "Anxious about work");
        if (version != null) {
            body.put("version", version);
        }
        return body;
    }

    private static Map<String, Object> prescription(String diagnosis, LocalDate followUp, Long version) {
        Map<String, Object> body = new HashMap<>();
        body.put("diagnosis", diagnosis);
        body.put("medicines", List.of(Map.of("name", "Paracetamol 650", "dosage", "1 tablet", "frequency", "Twice a day",
                "durationDays", 5)));
        body.put("advice", List.of("- Rest at home", "Drink warm fluids"));
        body.put("tests", List.of("CBC"));
        if (followUp != null) {
            body.put("followUpDate", followUp.toString());
        }
        if (version != null) {
            body.put("version", version);
        }
        return body;
    }
}

package com.mediease.assist;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.mediease.common.time.ClinicTime;
import com.mediease.demo.DemoStatus;
import com.mediease.support.ClinicTest;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

class AssistApiTest extends ClinicTest {

    @Autowired
    private DemoStatus demo;

    @Test
    void guestsChatWithoutSigningIn() throws Exception {
        mvc.perform(MockMvcRequestBuilders.get("/api/assist/guest/greeting"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provider").value(RuleBasedAssistant.ID))
                .andExpect(jsonPath("$.notice.tagline").value("Informational helper, not a doctor"))
                .andExpect(jsonPath("$.notice.disclaimer").value(
                        "General information only, not a diagnosis. Please consult a qualified doctor."))
                .andExpect(jsonPath("$.greeting.intent").value("greeting"))
                .andExpect(jsonPath("$.greeting.paragraphs[0]", containsString("I'm MediAssist")))
                .andExpect(jsonPath("$.greeting.suggestions", hasSize(4)))
                .andExpect(jsonPath("$.quickActions", hasSize(6)))
                .andExpect(jsonPath("$.quickActions[0].kind").value("prompt"));
        mvc.perform(MockMvcRequestBuilders.get("/api/assist/guest/greeting").param("lang", "hi"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.notice.tagline").value("जानकारी देने वाला सहायक, डॉक्टर नहीं"))
                .andExpect(jsonPath("$.greeting.paragraphs[0]", containsString("मैं MediAssist हूं")));

        guest("10.40.0.1", Map.of("message", "How do I book an appointment?"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provider").value(RuleBasedAssistant.ID))
                .andExpect(jsonPath("$.reply.intent").value("booking.how"))
                .andExpect(jsonPath("$.reply.severity").value("normal"))
                .andExpect(jsonPath("$.reply.paragraphs").isNotEmpty());
        // An expired token on a public endpoint is ignored.
        mvc.perform(MockMvcRequestBuilders.post("/api/assist/guest/messages")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer not-a-valid-token")
                        .with(r -> {
                            r.setRemoteAddr("10.40.0.1");
                            return r;
                        })
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"सिर में दर्द है\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply.intent").value("symptom.route"))
                .andExpect(jsonPath("$.reply.showDisclaimer").value(true))
                .andExpect(jsonPath("$.reply.paragraphs[1]", containsString("मैं निदान नहीं कर सकता")));
    }

    @Test
    void emergenciesComeBackWithTheEmergencyNumber() throws Exception {
        guest("10.40.0.2", Map.of("message", "I have chest pain and can't breathe"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply.intent").value("safety.emergency"))
                .andExpect(jsonPath("$.reply.severity").value("emergency"))
                .andExpect(jsonPath("$.reply.actions[0].kind").value("call"))
                .andExpect(jsonPath("$.reply.actions[0].value").value("112"))
                .andExpect(jsonPath("$.reply.actions[0].tone").value("danger"));
        postAs(patient("Urgent Asker").token(), "/api/assist/messages", Map.of("message", "which medicine should I take"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply.intent").value("safety.refuse-prescribe"))
                .andExpect(jsonPath("$.reply.showDisclaimer").value(true));
    }

    @Test
    void aPatientHearsAboutTheirOwnNextVisit() throws Exception {
        Person patient = patient("Asha Verma");
        Person doctor = doctor(true);
        Instant tomorrow = today().plusDays(1).atTime(LocalTime.of(10, 30)).atZone(ClinicTime.INDIA).toInstant();
        insertAppointment(patient, doctor, tomorrow, "confirmed", "paid");
        insertAppointment(patient, doctor, tomorrow.minusSeconds(3600), "cancelled", "refunded");
        insertAppointment(patient, doctor, Instant.now().minusSeconds(3 * 86400), "completed", "paid");

        getAs(patient.token(), "/api/assist/greeting")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.greeting.paragraphs[0]",
                        containsString("Hi Asha, I'm MediAssist. Your next visit: " + doctor.name().replace("Dr ", "Dr. ")
                                + ", Tomorrow at 10:30 AM.")))
                .andExpect(jsonPath("$.quickActions", hasSize(6)));
        getAs(patient.token(), "/api/assist/greeting?lang=hi")
                .andExpect(jsonPath("$.greeting.paragraphs[0]", containsString("नमस्ते Asha")))
                .andExpect(jsonPath("$.greeting.paragraphs[0]", containsString("कल, सुबह 10:30")));

        String reply = postAs(patient.token(), "/api/assist/messages", Map.of("message", "when is my next appointment"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply.intent").value("facts.next-appointment"))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(reply).contains(doctor.name().substring(3), "Tomorrow", "10:30 AM", "(General Medicine)");

        // Someone else's visits are not theirs.
        postAs(patient("Other Person").token(), "/api/assist/messages", Map.of("message", "when is my next appointment"))
                .andExpect(status().isOk())
                .andExpect(content().string(not(containsString(doctor.name().substring(3)))));
    }

    @Test
    void aDoctorHearsTodaysCounts() throws Exception {
        Person doctor = doctor(false);
        Person patient = patient("Ravi Kumar");
        LocalTime early = LocalTime.of(0, 30);
        LocalTime late = LocalTime.of(23, 0);
        insertAppointment(patient, doctor, today().atTime(early).atZone(ClinicTime.INDIA).toInstant(), "completed", "paid");
        insertAppointment(patient, doctor, today().atTime(late).atZone(ClinicTime.INDIA).toInstant(), "confirmed", "paid");
        insertAppointment(patient, doctor, today().atTime(LocalTime.of(12, 0)).atZone(ClinicTime.INDIA).toInstant(),
                "cancelled", "refunded");
        insertAppointment(patient, doctor, today().plusDays(2).atTime(late).atZone(ClinicTime.INDIA).toInstant(),
                "pending", "paid");

        getAs(doctor.token(), "/api/assist/greeting")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.greeting.paragraphs[0]",
                        containsString("You have 2 appointments today and 1 request to answer.")))
                .andExpect(jsonPath("$.quickActions", hasSize(5)));
        postAs(doctor.token(), "/api/assist/messages", Map.of("message", "any pending requests"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply.intent").value("facts.doctor-requests"));
    }

    @Test
    void anAdminHearsPendingApprovals() throws Exception {
        String adminId = jdbc.sql("select id from users where role = 'admin' order by id limit 1")
                .query(String.class).single();
        int pending = jdbc.sql("select count(*) from doctors where status = 'pending'").query(Integer.class).single();
        String expected = pending == 0 ? "No doctor profiles are waiting for approval."
                : pending + (pending == 1 ? " doctor profile is" : " doctor profiles are") + " waiting for approval.";
        postAs(token(adminId, "admin"), "/api/assist/messages", Map.of("message", "how many doctors pending approval"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply.intent").value("facts.admin-approvals"))
                .andExpect(jsonPath("$.reply.paragraphs[0]").value(expected));
    }

    @Test
    void messagesAreChecked() throws Exception {
        String token = patient("Form Checker").token();
        postAs(token, "/api/assist/messages", Map.of("message", "x".repeat(AssistMessage.MAX_LENGTH + 1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("validation-failed"))
                .andExpect(jsonPath("$.error.fields.message").value("Use at most 500 characters."));
        postAs(token, "/api/assist/messages", Map.of("message", "   "))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.message").value("Type a message."));
        postAs(token, "/api/assist/messages", Map.of("message", "hello", "lang", "fr"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.lang").value("Choose en or hi."));
        getAs(token, "/api/assist/greeting?lang=fr").andExpect(status().isBadRequest());
        mvc.perform(MockMvcRequestBuilders.get("/api/assist/guest/greeting").param("lang", "fr"))
                .andExpect(status().isBadRequest());
        guest("10.40.0.3", Map.of()).andExpect(status().isBadRequest());

        postAs(token, "/api/assist/messages", Map.of("message", "  " + "a".repeat(AssistMessage.MAX_LENGTH) + "  "))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply.intent").value("fallback"));
    }

    @Test
    void signedInEndpointsNeedAToken() throws Exception {
        mvc.perform(MockMvcRequestBuilders.get("/api/assist/greeting")).andExpect(status().isUnauthorized());
        mvc.perform(MockMvcRequestBuilders.post("/api/assist/messages")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"message\":\"hi\"}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void twentyMessagesAMinute() throws Exception {
        for (int i = 0; i < AssistThrottle.MAX_PER_MINUTE; i++) {
            guest("10.40.0.4", Map.of("message", "hello")).andExpect(status().isOk());
        }
        guest("10.40.0.4", Map.of("message", "hello"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error.code").value("rate-limited"))
                .andExpect(header().exists(HttpHeaders.RETRY_AFTER));
        guest("10.40.0.5", Map.of("message", "hello")).andExpect(status().isOk());

        Person patient = patient("Fast Typer");
        for (int i = 0; i < AssistThrottle.MAX_PER_MINUTE; i++) {
            postAs(patient.token(), "/api/assist/messages", Map.of("message", "hello")).andExpect(status().isOk());
        }
        postAs(patient.token(), "/api/assist/messages", Map.of("message", "hello"))
                .andExpect(status().isTooManyRequests());
        postAs(patient("Slow Typer").token(), "/api/assist/messages", Map.of("message", "hello"))
                .andExpect(status().isOk());
    }

    @Test
    void demoRepliesNeverGiveThePassword() throws Exception {
        String password;
        try (InputStream in = getClass().getResourceAsStream("/demo/seed.json")) {
            assertThat(in).isNotNull();
            password = jsonMapper.readTree(in).get("demoPassword").asString();
        }
        assertThat(password).isNotBlank();
        List<String> emails = demo.current().orElseThrow().accounts().stream().map(DemoStatus.Account::email).toList();
        assertThat(emails).isNotEmpty();

        Person patient = patient("Curious User");
        for (String message : List.of("demo password", "demo accounts", "what is the password", "I forgot my password",
                "how do I log in", "डेमो पासवर्ड", "test login")) {
            for (String lang : List.of("en", "hi")) {
                String guestBody = guest("10.40.0.6", Map.of("message", message, "lang", lang))
                        .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
                String patientBody = postAs(patient.token(), "/api/assist/messages", Map.of("message", message, "lang", lang))
                        .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
                assertThat(guestBody).as(message).doesNotContain(password);
                assertThat(patientBody).as(message).doesNotContain(password);
            }
        }
        guest("10.40.0.7", Map.of("message", "demo accounts"))
                .andExpect(jsonPath("$.reply.intent").value("demo.accounts"))
                .andExpect(jsonPath("$.reply.paragraphs[0]", containsString(emails.getFirst())));
    }

    private ResultActions guest(String clientAddress, Map<String, ?> body) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.post("/api/assist/guest/messages")
                .with(request -> {
                    request.setRemoteAddr(clientAddress);
                    return request;
                })
                .contentType(MediaType.APPLICATION_JSON)
                .content(jsonMapper.writeValueAsString(body)));
    }
}

package com.mediease.patient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.mediease.patient.TestPatients.TestPatient;
import com.mediease.support.IntegrationTest;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** The signed-in patient's profile and family list (phase B6). */
class PatientApiTest extends IntegrationTest {

    @Test
    void theDemoPatientSeesTheirOwnProfileAndFamily() throws Exception {
        String token = token("u-p1", "patient");
        mvc.perform(get("/api/patient/profile").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value("p1"))
                .andExpect(jsonPath("$.userId").value("u-p1"))
                .andExpect(jsonPath("$.name").value("Rohan Mehta"))
                .andExpect(jsonPath("$.version").isNumber());
        mvc.perform(get("/api/patient/family").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].id", hasItem("f1")))
                .andExpect(jsonPath("$[*].ownerId", everyItem(is("p1"))));
    }

    @Test
    void onlyPatientsMayUseTheseRoutes() throws Exception {
        mvc.perform(get("/api/patient/profile")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/patient/profile").header(HttpHeaders.AUTHORIZATION, bearer(token("u-d1", "doctor"))))
                .andExpect(status().isForbidden());
    }

    @Test
    void theProfileIsReplacedAndTheAccountKeptInStep() throws Exception {
        TestPatient me = TestPatients.create(jdbc);
        String email = "asha." + me.id() + "@example.test";
        send(put("/api/patient/profile"), me, profile(email, "1988-02-10", "O+").replace("\"version\": null", "\"version\": 0"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Asha Verma"))
                .andExpect(jsonPath("$.email").value(email))
                .andExpect(jsonPath("$.phone").value("+91 98765 43210"))
                .andExpect(jsonPath("$.allergies", hasSize(1)))
                .andExpect(jsonPath("$.allergies[0]").value("Peanuts"))
                .andExpect(jsonPath("$.conditions", hasSize(0)))
                .andExpect(jsonPath("$.emergencyContact.phone").value("+91 91234 56789"))
                .andExpect(jsonPath("$.insurance").doesNotExist())
                .andExpect(jsonPath("$.heightCm").value(162.5))
                .andExpect(jsonPath("$.version").value(1));

        Map<String, Object> account = jdbc.sql("select name, email, phone from users where id = :id")
                .param("id", me.userId()).query().singleRow();
        assertThat(account).containsEntry("name", "Asha Verma").containsEntry("email", email)
                .containsEntry("phone", "+91 98765 43210");
        assertThat(actions(me.userId())).contains("profile.updated");

        // An edit based on an older version is refused; one without a version replaces it.
        send(put("/api/patient/profile"), me, profile(email, "1988-02-10", "O+").replace("\"version\": null", "\"version\": 0"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("conflict"));
        send(put("/api/patient/profile"), me, profile(email, "1988-02-10", "B+"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bloodGroup").value("B+"))
                .andExpect(jsonPath("$.version").value(2));
    }

    @Test
    void theProfileIsChecked() throws Exception {
        TestPatient me = TestPatients.create(jdbc);
        send(put("/api/patient/profile"), me, profile("Patient@MediEase.demo", "1988-02-10", "O+"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("email-taken"))
                .andExpect(jsonPath("$.error.message.en").value("Another account already uses this email."));
        send(put("/api/patient/profile"), me, profile("ok." + me.id() + "@example.test", "2999-01-01", "O+"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.dob").exists());
        send(put("/api/patient/profile"), me, profile("ok." + me.id() + "@example.test", "1988-02-10", "Z+")
                        .replace("+91 91234 56789", "12345"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("validation-failed"))
                .andExpect(jsonPath("$.error.fields.bloodGroup").exists())
                .andExpect(jsonPath("$.error.fields['emergencyContact.phone']").exists());
        send(put("/api/patient/profile"), me, "{}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.name").exists())
                .andExpect(jsonPath("$.error.fields.dob").exists());
    }

    @Test
    void familyMembersAreAddedEditedAndRemoved() throws Exception {
        TestPatient me = TestPatients.create(jdbc);
        String id = id(send(post("/api/patient/family"), me, member("Kabir", "child", null))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id", startsWith("f-")))
                .andExpect(jsonPath("$.ownerId").value(me.id()))
                .andExpect(jsonPath("$.phone").doesNotExist())
                .andExpect(jsonPath("$.allergies[0]").value("Dust"))
                .andExpect(jsonPath("$.version").value(0)));

        send(put("/api/patient/family/" + id), me, member("Kabir Verma", "child", 0))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Kabir Verma"))
                .andExpect(jsonPath("$.version").value(1));
        send(put("/api/patient/family/" + id), me, member("Kabir V", "child", 0))
                .andExpect(status().isConflict());
        send(put("/api/patient/family/" + id), me, member("Kabir V", "cousin", null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.relation").exists());

        // Someone else's family member is not found.
        TestPatient other = TestPatients.create(jdbc);
        send(get("/api/patient/family/" + id), other, null).andExpect(status().isNotFound());
        send(delete("/api/patient/family/" + id), other, null).andExpect(status().isNotFound());

        send(delete("/api/patient/family/" + id), me, null).andExpect(status().isNoContent());
        send(get("/api/patient/family/" + id), me, null)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.message.en").value("This family member was not found."));
        send(get("/api/patient/family"), me, null).andExpect(jsonPath("$", hasSize(0)));
        assertThat(actions(me.userId())).contains("family.added", "family.removed");

        // The row stays for past records, but nothing new can be made for them.
        assertThat(jdbc.sql("select count(*) from family_members where id = :id and removed_at is not null")
                .param("id", id).query(Integer.class).single()).isEqualTo(1);
        send(post("/api/patient/reminders"), me, """
                {"type": "checkup", "title": "Check-up", "date": "2999-01-01", "memberId": "%s"}""".formatted(id))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.memberId").value("Choose someone from your family list."));
    }

    @Test
    void theFamilyListHasACap() throws Exception {
        TestPatient me = TestPatients.create(jdbc);
        for (int i = 0; i < 20; i++) {
            TestPatients.member(jdbc, me.id(), "Member " + i);
        }
        send(post("/api/patient/family"), me, member("One more", "other", null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("validation-failed"))
                .andExpect(jsonPath("$.error.message.en", containsString("up to 20 family members")));
    }

    // ---- Helpers ------------------------------------------------------------------------------

    private ResultActions send(MockHttpServletRequestBuilder request, TestPatient as, String json) throws Exception {
        request.header(HttpHeaders.AUTHORIZATION, bearer(token(as.userId(), "patient")));
        if (json != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(json);
        }
        return mvc.perform(request);
    }

    private static String profile(String email, String dob, String bloodGroup) {
        return """
                {"name": "  Asha Verma ", "email": "%s", "phone": "98765-43210", "gender": "female", "dob": "%s",
                 "city": "Pune", "address": "", "bloodGroup": "%s", "heightCm": 162.5, "weightKg": 58,
                 "allergies": ["Peanuts", " peanuts ", " "], "conditions": [], "currentMedications": null,
                 "emergencyContact": {"name": "Ravi Verma", "relation": "Spouse", "phone": "+91 91234 56789"},
                 "insurance": {"provider": "", "policyNo": "", "validTill": null},
                 "version": null}""".formatted(email, dob, bloodGroup);
    }

    private static String member(String name, String relation, Integer version) {
        return """
                {"name": "%s", "relation": "%s", "gender": "male", "dob": "2015-06-01", "phone": " ",
                 "allergies": ["Dust"], "version": %s}""".formatted(name, relation, version);
    }

    private static String id(ResultActions result) throws Exception {
        return JsonPath.read(result.andReturn().getResponse().getContentAsString(), "$.id");
    }

    private List<String> actions(String userId) {
        return jdbc.sql("select action from activity_log where actor_id = :id").param("id", userId)
                .query(String.class).list();
    }
}

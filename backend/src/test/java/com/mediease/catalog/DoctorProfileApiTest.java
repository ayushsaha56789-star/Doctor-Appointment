package com.mediease.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.mediease.support.ClinicTest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** The signed-in doctor's own profile at /api/doctor/profile. */
class DoctorProfileApiTest extends ClinicTest {

    private static final String BIO_EN = "Family physician with a calm, practical approach to everyday health.";
    private static final String BIO_HI = "रोज़मर्रा की सेहत के लिए शांत और व्यावहारिक पारिवारिक चिकित्सक।";
    private static final String LONG_AWARD =
            "Lifetime Contribution to Heart Health, Western India Cardiac Society (fictional), 2021";

    @Test
    void aDoctorReadsTheirProfileWhileAwaitingApproval() throws Exception {
        Person doctor = doctor(false);
        jdbc.sql("update doctors set status = 'pending' where id = :id").param("id", doctor.id()).update();

        getAs(doctor.token(), "/api/doctor/profile")
                .andExpect(status().isOk())
                // The public profile's fields sit beside the status, not under a nested object.
                .andExpect(jsonPath("$.id").value(doctor.id()))
                .andExpect(jsonPath("$.name").value(doctor.name()))
                .andExpect(jsonPath("$.status").value("pending"))
                .andExpect(jsonPath("$.profile").doesNotExist())
                .andExpect(jsonPath("$.bio.en").exists())
                .andExpect(jsonPath("$.hospital.id").value("h1"))
                .andExpect(jsonPath("$.slotMinutes").value(30))
                .andExpect(jsonPath("$.nextSlots", hasSize(CatalogService.NEXT_SLOTS)))
                .andExpect(jsonPath("$.userId").doesNotExist());
        // Patients still cannot find them.
        mvc.perform(MockMvcRequestBuilders.get("/api/doctors/" + doctor.id())).andExpect(status().isNotFound());
    }

    @Test
    void savingReplacesTheEditableFields() throws Exception {
        Person doctor = doctor(false);
        long version = version(doctor);
        Map<String, Object> body = profile();
        body.put("bio", Map.of("en", "  " + BIO_EN + "  ", "hi", BIO_HI));
        body.put("modes", List.of("video", "in-person"));
        body.put("languages", List.of(" English ", "english", "", "Hindi"));
        body.put("expertise", List.of("Zygomycosis follow-up", "Diabetes care"));
        body.put("awards", List.of());

        putAs(doctor.token(), body)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("active"))
                .andExpect(jsonPath("$.bio.en").value(BIO_EN))
                .andExpect(jsonPath("$.bio.hi").value(BIO_HI))
                .andExpect(jsonPath("$.fee").value(750))
                .andExpect(jsonPath("$.videoFee").value(600))
                .andExpect(jsonPath("$.modes", contains("in-person", "video")))
                .andExpect(jsonPath("$.languages", contains("English", "Hindi")))
                .andExpect(jsonPath("$.expertise", contains("Zygomycosis follow-up", "Diabetes care")))
                .andExpect(jsonPath("$.services", contains("Health check-ups")))
                .andExpect(jsonPath("$.awards", hasSize(0)));

        // Awards may be longer than the other entries, as the seeded ones are.
        body.put("awards", List.of(LONG_AWARD));
        putAs(doctor.token(), body).andExpect(status().isOk()).andExpect(jsonPath("$.awards", contains(LONG_AWARD)));

        // Search reads the saved profile; the hours' version is left alone.
        mvc.perform(MockMvcRequestBuilders.get("/api/doctors").param("q", "zygomycosis"))
                .andExpect(jsonPath("$.items[*].id", contains(doctor.id())))
                .andExpect(jsonPath("$.items[0].fee").value(750));
        assertThat(version(doctor)).isEqualTo(version);
        assertThat(activity(doctor.name())).anySatisfy(row -> {
            assertThat(row.get("action")).isEqualTo("doctor.updated");
            assertThat(row.get("details")).isEqualTo("Profile");
        });
    }

    @Test
    void theVideoFeeIsDroppedWithVideo() throws Exception {
        Person doctor = doctor(false);
        Map<String, Object> body = profile();
        body.put("modes", List.of("in-person"));
        putAs(doctor.token(), body)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.modes", contains("in-person")))
                .andExpect(jsonPath("$.videoFee").doesNotExist());
        assertThat(jdbc.sql("select count(*) from doctors where id = :id and video_fee is null").param("id", doctor.id())
                .query(Integer.class).single()).isEqualTo(1);

        body.put("modes", List.of("in-person", "video"));
        body.remove("videoFee");
        putAs(doctor.token(), body)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.videoFee").value("Enter your video consultation fee."));
    }

    @Test
    void badFieldsAreNamed() throws Exception {
        Person doctor = doctor(false);
        Map<String, Object> body = profile();
        body.put("bio", Map.of("en", "Too short.", "hi", " "));
        body.put("fee", 50);
        body.put("modes", List.of("phone"));
        body.put("languages", List.of(" "));
        List<String> many = new ArrayList<>();
        for (int i = 0; i < 21; i++) {
            many.add("Service " + i);
        }
        body.put("services", many);
        body.put("expertise", List.of("x".repeat(61)));
        body.put("awards", List.of("x".repeat(121)));

        Map<String, Object> error = read(putAs(doctor.token(), body).andExpect(status().isBadRequest()).andReturn());
        @SuppressWarnings("unchecked")
        Map<String, Object> fields = (Map<String, Object>) ((Map<String, Object>) error.get("error")).get("fields");
        assertThat(fields).containsKeys("bio.en", "bio.hi", "fee", "languages", "services", "expertise[0]");
        assertThat(fields.keySet()).anyMatch(k -> k.startsWith("modes"));
        assertThat(fields.keySet()).anyMatch(k -> k.startsWith("awards"));

        // Nothing was saved.
        getAs(doctor.token(), "/api/doctor/profile").andExpect(jsonPath("$.fee").value(500));
    }

    @Test
    void onlyDoctorsHaveAProfileHere() throws Exception {
        getAs(patient("Not A Doctor").token(), "/api/doctor/profile").andExpect(status().isForbidden());
        mvc.perform(MockMvcRequestBuilders.get("/api/doctor/profile")).andExpect(status().isUnauthorized());
    }

    private static Map<String, Object> profile() {
        Map<String, Object> body = new HashMap<>();
        body.put("bio", Map.of("en", BIO_EN, "hi", BIO_HI));
        body.put("fee", 750);
        body.put("videoFee", 600);
        body.put("modes", List.of("in-person", "video"));
        body.put("languages", List.of("English"));
        body.put("expertise", List.of("Diabetes care"));
        body.put("services", List.of("Health check-ups"));
        body.put("awards", List.of("Best Clinician 2024"));
        return body;
    }

    private long version(Person doctor) {
        return jdbc.sql("select version from doctors where id = :id").param("id", doctor.id()).query(Long.class).single();
    }

    private ResultActions putAs(String token, Map<String, ?> body) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.put("/api/doctor/profile")
                .header(HttpHeaders.AUTHORIZATION, bearer(token))
                .contentType(MediaType.APPLICATION_JSON)
                .content(jsonMapper.writeValueAsString(body)));
    }
}

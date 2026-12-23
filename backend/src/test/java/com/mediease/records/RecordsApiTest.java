package com.mediease.records;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.mediease.common.error.ApiException;
import com.mediease.patient.TestPatients;
import com.mediease.patient.TestPatients.TestPatient;
import com.mediease.support.IntegrationTest;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** Medical records, their files, and sharing them with doctors (phase B6). */
class RecordsApiTest extends IntegrationTest {

    private static final byte[] PNG = bytes(new byte[] {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'}, 64);
    private static final byte[] PDF = bytes("%PDF-1.4\n".getBytes(StandardCharsets.US_ASCII), 64);

    @Autowired
    private RecordShares shares;

    @AfterEach
    void cleanUp() {
        TestPatients.cleanUp(jdbc);
    }

    @Test
    void theDemoPatientSeesTheirRecordsAndFamilyFilters() throws Exception {
        String token = bearer(token("u-p1", "patient"));
        mvc.perform(get("/api/patient/records").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].id", hasItem("r1")))
                .andExpect(jsonPath("$[*].id", hasItem("r5")));
        mvc.perform(get("/api/patient/records?memberId=self").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$[*].id", hasItem("r1")))
                .andExpect(jsonPath("$[*].id", not(hasItem("r5"))));
        mvc.perform(get("/api/patient/records?memberId=f2").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$[*].id", hasItem("r5")))
                .andExpect(jsonPath("$[*].id", not(hasItem("r1"))));
        // Seeded records carry file details only; there is nothing to download.
        mvc.perform(get("/api/patient/records/r2").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.file.stored").value(false))
                .andExpect(jsonPath("$.sharedWithDoctorIds[0]").value("d1"));
        mvc.perform(get("/api/patient/records/r2/file").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isNotFound());
    }

    @Test
    void aRecordIsAddedWithAFileAndDownloadedSafely() throws Exception {
        TestPatient me = TestPatients.create(jdbc);
        String id = id(mvc.perform(multipart("/api/patient/records")
                        .file(json("record", record("Blood test", "lab-report", "2025-11-02")))
                        .file(new MockMultipartFile("file", "../../x<script>.png", "text/html", PNG))
                        .header(HttpHeaders.AUTHORIZATION, bearer(token(me.userId(), "patient"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id", startsWith("r-")))
                .andExpect(jsonPath("$.patientId").value(me.id()))
                .andExpect(jsonPath("$.source").value("uploaded"))
                .andExpect(jsonPath("$.tags", hasSize(2)))
                .andExpect(jsonPath("$.values[0].flag").value("high"))
                .andExpect(jsonPath("$.file.name").value("xscript.png"))
                .andExpect(jsonPath("$.file.mime").value("image/png"))
                .andExpect(jsonPath("$.file.size").value(PNG.length))
                .andExpect(jsonPath("$.file.stored").value(true)));

        send(get("/api/patient/records/" + id + "/file"), me, null)
                .andExpect(status().isOk())
                .andExpect(content().bytes(PNG))
                .andExpect(header().string(HttpHeaders.CONTENT_TYPE, "image/png"))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, startsWith("attachment")))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, containsString("xscript.png")))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("Content-Security-Policy", "sandbox"))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("no-store")));

        // Replacing the file keeps the details; the name gets the extension of what was sent.
        mvc.perform(multipart(HttpMethod.PUT, "/api/patient/records/" + id + "/file")
                        .file(new MockMultipartFile("file", "scan.jpeg", "image/jpeg", PDF))
                        .header(HttpHeaders.AUTHORIZATION, bearer(token(me.userId(), "patient"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Blood test"))
                .andExpect(jsonPath("$.file.name").value("scan.pdf"))
                .andExpect(jsonPath("$.file.mime").value("application/pdf"));
        send(delete("/api/patient/records/" + id + "/file"), me, null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.file").doesNotExist());
        send(delete("/api/patient/records/" + id + "/file"), me, null).andExpect(status().isNotFound());
    }

    @Test
    void aRecordWithoutAFileIsEditedAndDeleted() throws Exception {
        TestPatient me = TestPatients.create(jdbc);
        String id = id(send(post("/api/patient/records"), me, record("X-ray", "imaging", "2025-10-01"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.file").doesNotExist())
                .andExpect(jsonPath("$.version").value(0)));

        send(put("/api/patient/records/" + id), me, record("Chest X-ray", "imaging", "2025-10-01").replace("\"version\": null", "\"version\": 0"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Chest X-ray"))
                .andExpect(jsonPath("$.version").value(1));
        send(put("/api/patient/records/" + id), me, record("Old", "imaging", "2025-10-01").replace("\"version\": null", "\"version\": 0"))
                .andExpect(status().isConflict());
        send(put("/api/patient/records/" + id), me, record("Later", "imaging", "2999-01-01"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.date").exists());
        send(put("/api/patient/records/" + id), me, record("Odd", "horoscope", "2025-10-01"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.type").exists());

        TestPatient other = TestPatients.create(jdbc);
        send(get("/api/patient/records/" + id), other, null).andExpect(status().isNotFound());
        send(delete("/api/patient/records/" + id), other, null).andExpect(status().isNotFound());

        send(delete("/api/patient/records/" + id), me, null).andExpect(status().isNoContent());
        send(get("/api/patient/records/" + id), me, null).andExpect(status().isNotFound());
        assertThat(jdbc.sql("select action from activity_log where actor_id = :id").param("id", me.userId())
                .query(String.class).list()).contains("record.uploaded", "record.deleted");
    }

    @Test
    void filesAreChecked() throws Exception {
        TestPatient me = TestPatients.create(jdbc);
        String token = bearer(token(me.userId(), "patient"));
        // A program renamed to .pdf is refused by its content, not its name.
        byte[] program = bytes("MZ".getBytes(StandardCharsets.US_ASCII), 64);
        mvc.perform(multipart("/api/patient/records").file(json("record", record("Report", "other", "2025-01-01")))
                        .file(new MockMultipartFile("file", "report.pdf", "application/pdf", program))
                        .header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.error.code").value("bad-type"));
        mvc.perform(multipart("/api/patient/records").file(json("record", record("Report", "other", "2025-01-01")))
                        .file(new MockMultipartFile("file", "empty.pdf", "application/pdf", new byte[0]))
                        .header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.file").value("This file is empty."));
        byte[] big = Arrays.copyOf(PDF, 10 * 1024 * 1024 + 1);
        mvc.perform(multipart("/api/patient/records").file(json("record", record("Report", "other", "2025-01-01")))
                        .file(new MockMultipartFile("file", "big.pdf", "application/pdf", big))
                        .header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isContentTooLarge())
                .andExpect(jsonPath("$.error.code").value("too-large"));
        mvc.perform(multipart("/api/patient/records").file(json("record", "{\"title\": \"\"}"))
                        .header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.title").exists());
        assertThat(jdbc.sql("select count(*) from medical_records where patient_id = :id").param("id", me.id())
                .query(Integer.class).single()).isZero();
    }

    @Test
    void eachPatientHasAStorageLimit() throws Exception {
        TestPatient me = TestPatients.create(jdbc);
        String first = id(send(post("/api/patient/records"), me, record("Scan", "imaging", "2025-01-01")));
        // 50 MB already stored (the test limit is the default).
        jdbc.sql("""
                        insert into record_files (record_id, content, sha256, created_at)
                        values (:id, convert_to(repeat('a', 50 * 1024 * 1024), 'UTF8'), repeat('0', 64), now())""")
                .param("id", first)
                .update();
        mvc.perform(multipart("/api/patient/records").file(json("record", record("More", "other", "2025-01-01")))
                        .file(new MockMultipartFile("file", "more.png", "image/png", PNG))
                        .header(HttpHeaders.AUTHORIZATION, bearer(token(me.userId(), "patient"))))
                .andExpect(status().isInsufficientStorage())
                .andExpect(jsonPath("$.error.code").value("storage-full"));
        // Replacing the stored file only counts the difference.
        mvc.perform(multipart(HttpMethod.PUT, "/api/patient/records/" + first + "/file")
                        .file(new MockMultipartFile("file", "small.png", "image/png", PNG))
                        .header(HttpHeaders.AUTHORIZATION, bearer(token(me.userId(), "patient"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.file.size").value(PNG.length));
    }

    @Test
    void sharedDoctorsCanOpenRecordsAndThePatientSeesWhen() throws Exception {
        TestPatient me = TestPatients.create(jdbc);
        String id = id(mvc.perform(multipart("/api/patient/records")
                .file(json("record", record("ECG", "lab-report", "2025-09-09")))
                .file(new MockMultipartFile("file", "ecg.pdf", "application/pdf", PDF))
                .header(HttpHeaders.AUTHORIZATION, bearer(token(me.userId(), "patient")))));
        String doctor = bearer(token("u-d1", "doctor"));

        // Not shared yet: the doctor can't tell it exists.
        mvc.perform(get("/api/doctor/records/" + id).header(HttpHeaders.AUTHORIZATION, doctor))
                .andExpect(status().isNotFound());

        send(put("/api/patient/records/" + id + "/shares"), me, "{\"doctorIds\": [\"d25\"]}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.doctorIds").exists());
        send(put("/api/patient/records/" + id + "/shares"), me, "{\"doctorIds\": [\"d1\", \"d1\"]}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sharedWithDoctorIds", hasSize(1)))
                .andExpect(jsonPath("$.sharedWithDoctorIds[0]").value("d1"));

        mvc.perform(get("/api/doctor/records?patientId=" + me.id()).header(HttpHeaders.AUTHORIZATION, doctor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].id", hasItem(id)));
        mvc.perform(get("/api/doctor/records/" + id).header(HttpHeaders.AUTHORIZATION, doctor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.patientName").value("Test Patient"))
                .andExpect(jsonPath("$.sharedWithDoctorIds").doesNotExist());
        mvc.perform(get("/api/doctor/records/" + id + "/file").header(HttpHeaders.AUTHORIZATION, doctor))
                .andExpect(status().isOk())
                .andExpect(content().bytes(PDF));
        mvc.perform(get("/api/doctor/records/" + id).header(HttpHeaders.AUTHORIZATION, bearer(token("u-d2", "doctor"))))
                .andExpect(status().isNotFound());
        mvc.perform(get("/api/doctor/records/" + id).header(HttpHeaders.AUTHORIZATION, bearer(token(me.userId(), "patient"))))
                .andExpect(status().isForbidden());

        String log = send(get("/api/patient/records/" + id + "/access"), me, null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].doctorId").value("d1"))
                .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<String>>read(log, "$[*].action")).containsExactlyInAnyOrder("viewed", "downloaded");

        // Stopping sharing closes it again.
        send(put("/api/patient/records/" + id + "/shares"), me, "{\"doctorIds\": []}")
                .andExpect(jsonPath("$.sharedWithDoctorIds", hasSize(0)));
        mvc.perform(get("/api/doctor/records/" + id + "/file").header(HttpHeaders.AUTHORIZATION, doctor))
                .andExpect(status().isNotFound());
    }

    @Test
    void bookingSharesOnlyThePatientsOwnRecords() throws Exception {
        TestPatient me = TestPatients.create(jdbc);
        String id = id(send(post("/api/patient/records"), me, record("Report", "other", "2025-01-01")));

        shares.grant(me.id(), "d2", List.of(id, id));
        shares.grant(me.id(), "d2", List.of(id));
        shares.grant(me.id(), "d2", List.of());
        send(get("/api/patient/records/" + id), me, null)
                .andExpect(jsonPath("$.sharedWithDoctorIds", hasSize(1)))
                .andExpect(jsonPath("$.sharedWithDoctorIds[0]").value("d2"))
                .andExpect(jsonPath("$.version").value(1));

        assertThatThrownBy(() -> shares.grant(me.id(), "d3", List.of(id, "r1")))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.fields()).containsKey("sharedRecordIds"));
        assertThat(jdbc.sql("select count(*) from record_shares where doctor_id = 'd3' and record_id in (:ids)")
                .param("ids", List.of(id, "r1")).query(Integer.class).single()).isZero();
    }

    // ---- Helpers ------------------------------------------------------------------------------

    private ResultActions send(MockHttpServletRequestBuilder request, TestPatient as, String body) throws Exception {
        request.header(HttpHeaders.AUTHORIZATION, bearer(token(as.userId(), "patient")));
        if (body != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(body);
        }
        return mvc.perform(request);
    }

    private static String record(String title, String type, String date) {
        return """
                {"title": "%s", "type": "%s", "date": "%s", "doctorName": "Dr. Rao", "facility": " ",
                 "tags": ["Blood", "blood ", "Yearly"], "notes": "",
                 "values": [{"label": "HbA1c", "value": "7.1", "unit": "%%", "flag": "high"}],
                 "version": null}""".formatted(title, type, date);
    }

    private static MockMultipartFile json(String part, String body) {
        return new MockMultipartFile(part, "", MediaType.APPLICATION_JSON_VALUE, body.getBytes(StandardCharsets.UTF_8));
    }

    private static String id(ResultActions result) throws Exception {
        return JsonPath.read(result.andReturn().getResponse().getContentAsString(), "$.id");
    }

    private static byte[] bytes(byte[] start, int size) {
        byte[] out = Arrays.copyOf(start, size);
        for (int i = start.length; i < size; i++) {
            out[i] = (byte) ('a' + i % 26);
        }
        return out;
    }
}

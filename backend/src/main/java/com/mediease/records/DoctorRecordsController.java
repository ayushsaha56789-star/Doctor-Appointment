package com.mediease.records;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Records patients have shared with the signed-in doctor. Doctors only. */
@RestController
@RequestMapping("/api/doctor/records")
@Tag(name = "Doctor records", description = "Records shared with the signed-in doctor. Others answer 404. "
        + "Each opening and download is shown to the patient.")
class DoctorRecordsController {

    private final DoctorRecordService records;

    DoctorRecordsController(DoctorRecordService records) {
        this.records = records;
    }

    @GetMapping
    @Operation(summary = "Records shared with me, newest first")
    List<DoctorRecordView> list(@AuthenticationPrincipal Jwt jwt, @RequestParam(required = false) String patientId) {
        return records.list(jwt, patientId);
    }

    @GetMapping("/{id}")
    @Operation(summary = "Open a shared record", description = "Written to the record's access log.")
    DoctorRecordView get(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return records.get(jwt, id);
    }

    @GetMapping("/{id}/file")
    @Operation(summary = "Download a shared record's file", description = "Written to the record's access log.")
    ResponseEntity<byte[]> file(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return FileResponses.attachment(records.file(jwt, id));
    }
}

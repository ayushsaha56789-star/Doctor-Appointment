package com.mediease.records;

import com.mediease.patient.CurrentPatient;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** The signed-in patient's medical records. Patients only. */
@RestController
@RequestMapping("/api/patient/records")
@Tag(name = "Patient records", description = "Medical records and their files (PDF, PNG, JPG or WebP, up to 10 MB). "
        + "Files are kept in the database of this demo; do not upload real medical records.")
class PatientRecordsController {

    private final CurrentPatient current;
    private final RecordService records;

    PatientRecordsController(CurrentPatient current, RecordService records) {
        this.current = current;
        this.records = records;
    }

    @GetMapping
    @Operation(summary = "Records, newest first")
    List<RecordView> list(@AuthenticationPrincipal Jwt jwt,
                          @Parameter(description = "A family member's id, or self for the account holder's own records")
                          @RequestParam(required = false) String memberId) {
        return records.list(current.require(jwt), memberId);
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Add a record with a file",
            description = "Parts: record (JSON, Content-Type application/json) and file. The type is read from the "
                    + "file's first bytes: 415 bad-type unless PDF, PNG, JPEG or WebP; 413 too-large over 10 MB; "
                    + "507 storage-full past the account's storage limit.")
    ResponseEntity<RecordView> createWithFile(@AuthenticationPrincipal Jwt jwt,
                                              @Valid @RequestPart("record") RecordRequest record,
                                              @RequestPart(name = "file", required = false) MultipartFile file) {
        return ResponseEntity.status(HttpStatus.CREATED).body(records.create(current.require(jwt), record, file));
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Add a record without a file")
    ResponseEntity<RecordView> create(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody RecordRequest body) {
        return ResponseEntity.status(HttpStatus.CREATED).body(records.create(current.require(jwt), body, null));
    }

    @GetMapping("/{id}")
    @Operation(summary = "One record")
    RecordView get(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return records.get(current.require(jwt), id);
    }

    @PutMapping("/{id}")
    @Operation(summary = "Replace a record's details", description = "The file is not changed.")
    RecordView update(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @Valid @RequestBody RecordRequest body) {
        return records.update(current.require(jwt), id, body);
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete a record with its file")
    ResponseEntity<Void> delete(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        records.delete(current.require(jwt), id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{id}/file")
    @Operation(summary = "Download the record's file")
    ResponseEntity<byte[]> file(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return FileResponses.attachment(records.file(current.require(jwt), id));
    }

    @PutMapping(path = "/{id}/file", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Attach or replace the record's file", description = "Part: file. Same checks as adding a record.")
    RecordView putFile(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @RequestPart("file") MultipartFile file) {
        return records.putFile(current.require(jwt), id, file);
    }

    @DeleteMapping("/{id}/file")
    @Operation(summary = "Remove the record's file; the details stay")
    RecordView removeFile(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return records.removeFile(current.require(jwt), id);
    }

    @PutMapping("/{id}/shares")
    @Operation(summary = "Set which doctors may open the record", description = "An empty list stops sharing it.")
    RecordView share(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @Valid @RequestBody SharesRequest body) {
        return records.share(current.require(jwt), id, body.doctorIds());
    }

    @GetMapping("/{id}/access")
    @Operation(summary = "When doctors opened the record or downloaded its file", description = "Newest first, the last 100.")
    List<RecordAccessView> accessLog(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return records.accessLog(current.require(jwt), id);
    }
}

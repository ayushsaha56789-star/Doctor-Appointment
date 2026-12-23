package com.mediease.health;

import com.mediease.patient.CurrentPatient;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.format.annotation.DateTimeFormat.ISO;
import org.springframework.http.HttpStatus;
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
import org.springframework.web.bind.annotation.RestController;

/** The signed-in patient's medicine reminders and dose log. Patients only. */
@RestController
@RequestMapping("/api/patient/medicines")
@Tag(name = "Patient medicines", description = "Medicine reminders exactly as prescribed, and the doses marked taken "
        + "or skipped. Shown in the app only (no SMS or email); the app never suggests or changes medicines.")
class MedicineController {

    private static final String MEMBER = "A family member's id, or self for the account holder's own";

    private final CurrentPatient current;
    private final MedicineService medicines;

    MedicineController(CurrentPatient current, MedicineService medicines) {
        this.current = current;
        this.medicines = medicines;
    }

    @GetMapping
    @Operation(summary = "Medicine reminders: active ones first", description = "Each carries its last 90 days of dose marks.")
    List<MedicineView> list(@AuthenticationPrincipal Jwt jwt,
                            @Parameter(description = MEMBER) @RequestParam(required = false) String memberId) {
        return medicines.list(current.require(jwt), memberId);
    }

    @PostMapping
    @Operation(summary = "Add a medicine reminder")
    ResponseEntity<MedicineView> create(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody MedicineRequest body) {
        return ResponseEntity.status(HttpStatus.CREATED).body(medicines.create(current.require(jwt), body));
    }

    @PostMapping("/from-prescription")
    @Operation(summary = "Add reminders for every medicine on a prescription",
            description = "Exactly as written: times from the frequency (1-0-1 is 08:00 and 21:00), every day from "
                    + "today for the prescribed days. 409 while reminders from it are still active.")
    ResponseEntity<List<MedicineView>> fromPrescription(@AuthenticationPrincipal Jwt jwt,
                                                        @Valid @RequestBody FromPrescriptionRequest body) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(medicines.fromPrescription(current.require(jwt), body.prescriptionId()));
    }

    @GetMapping("/doses")
    @Operation(summary = "A day's doses of the active medicines, earliest first",
            description = "Status: taken or skipped when marked; due once its time has come (India time); otherwise upcoming.")
    List<DoseView> doses(@AuthenticationPrincipal Jwt jwt,
                         @Parameter(description = "The day (yyyy-MM-dd); today when left out")
                         @RequestParam(required = false) @DateTimeFormat(iso = ISO.DATE) LocalDate date,
                         @Parameter(description = MEMBER) @RequestParam(required = false) String memberId) {
        return medicines.doses(current.require(jwt), date, memberId);
    }

    @GetMapping("/adherence")
    @Operation(summary = "Share of due doses marked taken", description = "Over the last 1 to 90 days, today included.")
    AdherenceView adherence(@AuthenticationPrincipal Jwt jwt,
                            @RequestParam(defaultValue = "7") int days,
                            @Parameter(description = MEMBER) @RequestParam(required = false) String memberId) {
        return medicines.adherence(current.require(jwt), days, memberId);
    }

    @GetMapping("/{id}")
    @Operation(summary = "One medicine reminder")
    MedicineView get(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return medicines.get(current.require(jwt), id);
    }

    @PutMapping("/{id}")
    @Operation(summary = "Replace a medicine reminder's details", description = "Send active false to pause it.")
    MedicineView update(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @Valid @RequestBody MedicineRequest body) {
        return medicines.update(current.require(jwt), id, body);
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete a medicine reminder with its dose log")
    ResponseEntity<Void> delete(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        medicines.delete(current.require(jwt), id);
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/{id}/doses/{date}/{time}")
    @Operation(summary = "Mark a dose taken or skipped",
            description = "Today or an earlier day, at one of the medicine's times. Replaces an earlier mark.")
    MedicineView logDose(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                         @PathVariable @DateTimeFormat(iso = ISO.DATE) LocalDate date, @PathVariable String time,
                         @Valid @RequestBody DoseRequest body) {
        return medicines.logDose(current.require(jwt), id, date, time, body.status());
    }

    @DeleteMapping("/{id}/doses/{date}/{time}")
    @Operation(summary = "Clear a dose mark")
    ResponseEntity<Void> undoDose(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                                  @PathVariable @DateTimeFormat(iso = ISO.DATE) LocalDate date,
                                  @PathVariable String time) {
        medicines.undoDose(current.require(jwt), id, date, time);
        return ResponseEntity.noContent().build();
    }
}

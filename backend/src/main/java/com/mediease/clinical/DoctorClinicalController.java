package com.mediease.clinical;

import com.mediease.doctor.CurrentDoctor;
import com.mediease.doctor.DoctorRef;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.LocalDate;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The signed-in doctor's patients, follow-ups and prescriptions. Doctors only. */
@RestController
@RequestMapping("/api/doctor")
@Tag(name = "Doctor clinical", description = "A doctor's patients, follow-ups and the prescriptions they wrote.")
class DoctorClinicalController {

    private final CurrentDoctor current;
    private final ClinicalQueries queries;
    private final ConsultationService consultations;

    DoctorClinicalController(CurrentDoctor current, ClinicalQueries queries, ConsultationService consultations) {
        this.current = current;
        this.queries = queries;
        this.consultations = consultations;
    }

    @GetMapping("/patients")
    @Operation(summary = "People with bookings with this doctor",
            description = "An account holder and each family member are listed apart. Pages count from 0.")
    PatientPage patients(@AuthenticationPrincipal Jwt jwt,
                         @Parameter(description = "Name, account holder, city, condition, booking reason or code")
                         @RequestParam(required = false) String q,
                         @Parameter(description = "all, upcoming or family") @RequestParam(required = false) String show,
                         @Parameter(description = "last, name, visits or next") @RequestParam(required = false) String sort,
                         @RequestParam(defaultValue = "0") int page,
                         @Parameter(description = "1 to 50, 12 by default") @RequestParam(required = false) Integer size) {
        return queries.patients(current.require(jwt), q, show, sort, page, size);
    }

    @GetMapping("/patients/{patientId}")
    @Operation(summary = "One person: details, household and every booking with notes and prescriptions",
            description = "Their shared records are at /api/doctor/records?patientId=.")
    PatientDetail patient(@AuthenticationPrincipal Jwt jwt, @PathVariable String patientId,
                          @Parameter(description = "A family member's id; leave out for the account holder")
                          @RequestParam(required = false) String memberId) {
        return queries.patient(current.require(jwt), patientId, memberId == null || memberId.isBlank() ? null : memberId);
    }

    @GetMapping("/follow-ups")
    @Operation(summary = "Follow-ups: suggested, overdue, booked, and recent visits without one")
    FollowUpList followUps(@AuthenticationPrincipal Jwt jwt,
                           @Parameter(description = "upcoming, overdue, booked or unset; leave out for all")
                           @RequestParam(required = false) String state) {
        return queries.followUps(current.require(jwt), state);
    }

    @PutMapping("/follow-ups/{appointmentId}")
    @Operation(summary = "Suggest a follow-up after a confirmed or completed visit",
            description = "1 to 365 days ahead. The patient gets a reminder on the day and a link to book it.")
    ResponseEntity<Void> setFollowUp(@AuthenticationPrincipal Jwt jwt, @PathVariable String appointmentId,
                                     @Valid @RequestBody FollowUpRequest body) {
        DoctorRef me = current.require(jwt);
        consultations.setFollowUp(me, appointmentId, body.date());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/prescriptions")
    @Operation(summary = "Prescriptions this doctor wrote, newest first", description = "Pages count from 0.")
    PrescriptionPage prescriptions(@AuthenticationPrincipal Jwt jwt,
                                   @Parameter(description = "Patient, diagnosis, medicine or booking code")
                                   @RequestParam(required = false) String q,
                                   @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                   @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                   @RequestParam(defaultValue = "0") int page,
                                   @Parameter(description = "1 to 50, 10 by default")
                                   @RequestParam(required = false) Integer size) {
        return queries.prescriptions(current.require(jwt), q, from, to, page, size);
    }

    @GetMapping("/prescriptions/{id}")
    @Operation(summary = "One prescription this doctor wrote")
    PrescriptionView prescription(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return queries.doctorPrescription(current.require(jwt), id);
    }
}

package com.mediease.clinical;

import com.mediease.patient.CurrentPatient;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The signed-in patient's prescriptions and visit summaries. Patients only. */
@RestController
@RequestMapping("/api/patient")
@Tag(name = "Patient prescriptions", description = "Prescriptions and visit summaries from the patient's doctors.")
class PatientClinicalController {

    private final CurrentPatient current;
    private final ClinicalQueries queries;

    PatientClinicalController(CurrentPatient current, ClinicalQueries queries) {
        this.current = current;
        this.queries = queries;
    }

    @GetMapping("/prescriptions")
    @Operation(summary = "Prescriptions, newest first")
    List<PrescriptionView> prescriptions(@AuthenticationPrincipal Jwt jwt,
                                         @Parameter(description = "A family member's id, or self for the account holder's own")
                                         @RequestParam(required = false) String memberId) {
        return queries.myPrescriptions(current.require(jwt), memberId);
    }

    @GetMapping("/prescriptions/{id}")
    @Operation(summary = "One prescription")
    PrescriptionView prescription(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return queries.myPrescription(current.require(jwt), id);
    }

    @GetMapping("/visits/{appointmentId}/summary")
    @Operation(summary = "How a visit went: the doctor's notes, prescription and suggested follow-up",
            description = "The doctor's private note is not included.")
    VisitSummaryView visitSummary(@AuthenticationPrincipal Jwt jwt, @PathVariable String appointmentId) {
        return queries.visitSummary(current.require(jwt), appointmentId);
    }
}

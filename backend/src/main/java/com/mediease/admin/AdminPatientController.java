package com.mediease.admin;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/patients")
@Tag(name = "Admin patients", description = "Patients, their visits and family, and activating or deactivating them.")
class AdminPatientController {

    private final CurrentAdmin current;
    private final PatientAdminService patients;

    AdminPatientController(CurrentAdmin current, PatientAdminService patients) {
        this.current = current;
        this.patients = patients;
    }

    @GetMapping
    @Operation(summary = "Patients, newest first", description = "Every word of q must appear in the name, email, phone or city. Pages count from 0.")
    AdminPatientPage list(@AuthenticationPrincipal Jwt jwt,
                          @Parameter(description = "active or inactive") @RequestParam(required = false) String status,
                          @RequestParam(required = false) String city,
                          @RequestParam(required = false) String q,
                          @RequestParam(defaultValue = "0") int page,
                          @Parameter(description = "1 to 100, 10 by default") @RequestParam(required = false) Integer size) {
        current.require(jwt);
        return patients.list(Filters.oneOf("status", status, PatientAdminService.STATUSES), Filters.query(city),
                Filters.query(q), page, Paging.size(size, PatientAdminService.PAGE_SIZE));
    }

    @GetMapping("/{id}")
    @Operation(summary = "One patient, with visit counts, family and latest appointments")
    AdminPatientDetail get(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        current.require(jwt);
        return patients.get(id);
    }

    @PatchMapping("/{id}/status")
    @Operation(summary = "Activate or deactivate a patient",
            description = "active or inactive. Their account follows: deactivating suspends it and signs them out.")
    AdminPatientDetail setStatus(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                                 @Valid @RequestBody StatusRequest body) {
        return patients.setStatus(current.require(jwt), id, body.status());
    }
}

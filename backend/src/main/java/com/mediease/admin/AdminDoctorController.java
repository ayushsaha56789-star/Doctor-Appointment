package com.mediease.admin;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/doctors")
@Tag(name = "Admin doctors", description = "Every doctor, whatever their status: add, edit, approve or deactivate.")
class AdminDoctorController {

    private final CurrentAdmin current;
    private final DoctorAdminService doctors;

    AdminDoctorController(CurrentAdmin current, DoctorAdminService doctors) {
        this.current = current;
        this.doctors = doctors;
    }

    @GetMapping
    @Operation(summary = "Doctors",
            description = "Every word of q must appear in the name, registration number, sub-specialty, hospital, city or specialization. Pages count from 0.")
    AdminDoctorPage list(@AuthenticationPrincipal Jwt jwt,
                         @Parameter(description = "active, pending or inactive") @RequestParam(required = false) String status,
                         @Parameter(description = "A specialization id") @RequestParam(required = false) String spec,
                         @RequestParam(required = false) String q,
                         @Parameter(description = "newest (default), name, rating, experience, fee or appointments")
                         @RequestParam(required = false) String sort,
                         @RequestParam(defaultValue = "0") int page,
                         @Parameter(description = "1 to 100, 10 by default") @RequestParam(required = false) Integer size) {
        current.require(jwt);
        return doctors.list(Filters.oneOf("status", status, DoctorAdminService.STATUSES), Filters.query(spec),
                Filters.query(q), Filters.sort(sort, DoctorAdminService.SORTS, "newest"), page,
                Paging.size(size, DoctorAdminService.PAGE_SIZE));
    }

    @GetMapping("/{id}")
    @Operation(summary = "One doctor, with their sign-in")
    AdminDoctor get(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        current.require(jwt);
        return doctors.get(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Add a doctor",
            description = "Creates the profile and a sign-in. Instead of a password, an invite link valid for 7 days is "
                    + "recorded in the email outbox (no email is sent). An email already in use is refused (409 email-taken).")
    AdminDoctor create(@AuthenticationPrincipal Jwt jwt, @RequestBody CreateDoctorRequest body) {
        return doctors.create(current.require(jwt), body);
    }

    @PutMapping("/{id}")
    @Operation(summary = "Edit a doctor's profile", description = "Pass the version you loaded to refuse the edit (409 conflict) if the doctor changed since.")
    AdminDoctor update(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @RequestBody UpdateDoctorRequest body) {
        return doctors.update(current.require(jwt), id, body);
    }

    @PatchMapping("/{id}/status")
    @Operation(summary = "Approve, deactivate or send back to pending",
            description = "active, pending or inactive. The doctor is notified. Bookings already made are kept.")
    AdminDoctor setStatus(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @Valid @RequestBody StatusRequest body) {
        return doctors.setStatus(current.require(jwt), id, body.status());
    }
}

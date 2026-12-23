package com.mediease.patient;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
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
import org.springframework.web.bind.annotation.RestController;

/** The signed-in patient's profile and family members. Patients only. */
@RestController
@RequestMapping("/api/patient")
@Tag(name = "Patient profile", description = "The signed-in patient's own profile and family members.")
class PatientController {

    private final CurrentPatient current;
    private final PatientService patients;

    PatientController(CurrentPatient current, PatientService patients) {
        this.current = current;
        this.patients = patients;
    }

    @GetMapping("/profile")
    @Operation(summary = "The signed-in patient's profile")
    ProfileView profile(@AuthenticationPrincipal Jwt jwt) {
        return patients.profile(current.require(jwt));
    }

    @PutMapping("/profile")
    @Operation(summary = "Replace the profile",
            description = "Send every field. Name, email and mobile number are copied to the account. "
                    + "With version, a profile changed in the meantime fails with 409 conflict.")
    ProfileView updateProfile(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ProfileRequest body) {
        return patients.updateProfile(current.require(jwt), body);
    }

    @GetMapping("/family")
    @Operation(summary = "Family members, oldest first")
    List<FamilyMemberView> family(@AuthenticationPrincipal Jwt jwt) {
        return patients.family(current.require(jwt));
    }

    @PostMapping("/family")
    @Operation(summary = "Add a family member", description = "At most 20 per account.")
    ResponseEntity<FamilyMemberView> addMember(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody FamilyMemberRequest body) {
        return ResponseEntity.status(HttpStatus.CREATED).body(patients.addMember(current.require(jwt), body));
    }

    @GetMapping("/family/{id}")
    @Operation(summary = "One family member")
    FamilyMemberView member(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return patients.member(current.require(jwt), id);
    }

    @PutMapping("/family/{id}")
    @Operation(summary = "Replace a family member's details")
    FamilyMemberView updateMember(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                                  @Valid @RequestBody FamilyMemberRequest body) {
        return patients.updateMember(current.require(jwt), id, body);
    }

    @DeleteMapping("/family/{id}")
    @Operation(summary = "Remove a family member",
            description = "Their past appointments and records stay on the account.")
    ResponseEntity<Void> removeMember(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        patients.removeMember(current.require(jwt), id);
        return ResponseEntity.noContent().build();
    }
}

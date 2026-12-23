package com.mediease.catalog;

import com.mediease.catalog.CatalogViews.OwnProfile;
import com.mediease.doctor.CurrentDoctor;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The signed-in doctor's own profile, readable while awaiting approval. Doctors only. */
@RestController
@RequestMapping("/api/doctor/profile")
@Tag(name = "Doctor profile", description = "The signed-in doctor's public profile and approval status.")
class DoctorProfileController {

    private final CurrentDoctor current;
    private final CatalogService catalog;

    DoctorProfileController(CurrentDoctor current, CatalogService catalog) {
        this.current = current;
        this.catalog = catalog;
    }

    @GetMapping
    @Operation(summary = "The profile as patients see it, with the approval status")
    OwnProfile get(@AuthenticationPrincipal Jwt jwt) {
        return catalog.ownProfile(current.require(jwt));
    }

    @PutMapping
    @Operation(summary = "Replace the bio, fees, consultation types, languages, expertise, services and awards",
            description = "Everything else on the profile is set at sign-up or by an admin; hours and booking "
                    + "settings are saved at /api/doctor/schedule.")
    OwnProfile save(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody DoctorProfileRequest body) {
        return catalog.saveProfile(current.require(jwt), body);
    }
}

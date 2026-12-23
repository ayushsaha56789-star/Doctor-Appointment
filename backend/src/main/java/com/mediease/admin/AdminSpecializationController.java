package com.mediease.admin;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/specializations")
@Tag(name = "Admin specializations", description = "Every specialization, hidden ones included: add, edit, show or hide.")
class AdminSpecializationController {

    private final CurrentAdmin current;
    private final SpecializationAdminService specializations;

    AdminSpecializationController(CurrentAdmin current, SpecializationAdminService specializations) {
        this.current = current;
        this.specializations = specializations;
    }

    @GetMapping
    @Operation(summary = "Every specialization, in the app's order, with its doctor counts")
    List<AdminSpecialization> list(@AuthenticationPrincipal Jwt jwt) {
        current.require(jwt);
        return specializations.list();
    }

    @GetMapping("/{id}")
    @Operation(summary = "One specialization")
    AdminSpecialization get(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        current.require(jwt);
        return specializations.get(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Add a specialization", description = "Its id is made from the English name, such as sports-medicine.")
    AdminSpecialization create(@AuthenticationPrincipal Jwt jwt, @RequestBody SpecializationRequest body) {
        return specializations.create(current.require(jwt), body);
    }

    @PutMapping("/{id}")
    @Operation(summary = "Edit a specialization", description = "There is no delete: hide it with active false.")
    AdminSpecialization update(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                               @RequestBody SpecializationRequest body) {
        return specializations.update(current.require(jwt), id, body);
    }
}

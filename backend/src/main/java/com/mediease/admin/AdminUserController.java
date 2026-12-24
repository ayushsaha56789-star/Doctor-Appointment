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
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/users")
@Tag(name = "Admin users", description = "Every account: suspend, reactivate or send a reset link.")
class AdminUserController {

    private final CurrentAdmin current;
    private final UserService users;

    AdminUserController(CurrentAdmin current, UserService users) {
        this.current = current;
        this.users = users;
    }

    @GetMapping
    @Operation(summary = "Accounts, newest first", description = "Every word of q must appear in the name, email or phone. Pages count from 0.")
    AdminUserPage list(@AuthenticationPrincipal Jwt jwt,
                       @Parameter(description = "patient, doctor or admin") @RequestParam(required = false) String role,
                       @Parameter(description = "active or suspended") @RequestParam(required = false) String status,
                       @RequestParam(required = false) String q,
                       @RequestParam(defaultValue = "0") int page,
                       @Parameter(description = "1 to 100, 10 by default") @RequestParam(required = false) Integer size) {
        current.require(jwt);
        return users.list(Filters.oneOf("role", role, UserService.ROLES),
                Filters.oneOf("status", status, UserService.STATUSES), Filters.query(q), page,
                Paging.size(size, UserService.PAGE_SIZE));
    }

    @GetMapping("/{id}")
    @Operation(summary = "One account")
    AdminUser get(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        current.require(jwt);
        return users.get(id);
    }

    @PatchMapping("/{id}/status")
    @Operation(summary = "Suspend or reactivate an account",
            description = "active or suspended. The account is signed out either way; you can't suspend your own (409 self).")
    AdminUser setStatus(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @Valid @RequestBody StatusRequest body) {
        return users.setStatus(current.require(jwt), id, body.status());
    }

    @PostMapping("/{id}/password-reset")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @Operation(summary = "Send a password reset link",
            description = "Records the link in the email outbox (no email is sent). A suspended account is refused (409 not-active).")
    void sendPasswordReset(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        users.sendPasswordReset(current.require(jwt), id);
    }
}

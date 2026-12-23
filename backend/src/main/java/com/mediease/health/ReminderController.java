package com.mediease.health;

import com.mediease.patient.CurrentPatient;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The signed-in patient's health reminders. Patients only. */
@RestController
@RequestMapping("/api/patient/reminders")
@Tag(name = "Patient reminders", description = "Health reminders, shown in the app only (no SMS or email).")
class ReminderController {

    private final CurrentPatient current;
    private final ReminderService reminders;

    ReminderController(CurrentPatient current, ReminderService reminders) {
        this.current = current;
        this.reminders = reminders;
    }

    @GetMapping
    @Operation(summary = "Reminders: open ones first, then by date and time")
    List<ReminderView> list(@AuthenticationPrincipal Jwt jwt,
                            @Parameter(description = "A family member's id, or self for the account holder's own")
                            @RequestParam(required = false) String memberId) {
        return reminders.list(current.require(jwt), memberId);
    }

    @PostMapping
    @Operation(summary = "Add a reminder", description = "The date must be today or later (India time).")
    ResponseEntity<ReminderView> create(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ReminderRequest body) {
        return ResponseEntity.status(HttpStatus.CREATED).body(reminders.create(current.require(jwt), body));
    }

    @GetMapping("/{id}")
    @Operation(summary = "One reminder")
    ReminderView get(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return reminders.get(current.require(jwt), id);
    }

    @PutMapping("/{id}")
    @Operation(summary = "Replace a reminder's details")
    ReminderView update(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @Valid @RequestBody ReminderRequest body) {
        return reminders.update(current.require(jwt), id, body);
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete a reminder")
    ResponseEntity<Void> delete(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        reminders.delete(current.require(jwt), id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/complete")
    @Operation(summary = "Mark done", description = "A weekly, monthly or yearly reminder moves to its next date instead.")
    ReminderView complete(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return reminders.complete(current.require(jwt), id);
    }

    @PostMapping("/{id}/reopen")
    @Operation(summary = "Mark not done")
    ReminderView reopen(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return reminders.reopen(current.require(jwt), id);
    }
}

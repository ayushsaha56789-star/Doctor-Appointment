package com.mediease.schedule;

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

/** The signed-in doctor's hours, days off and booking settings. Doctors only. */
@RestController
@RequestMapping("/api/doctor/schedule")
@Tag(name = "Doctor schedule", description = "Weekly hours, slot length, days off and booking settings.")
class ScheduleController {

    private final CurrentDoctor current;
    private final ScheduleService schedules;

    ScheduleController(CurrentDoctor current, ScheduleService schedules) {
        this.current = current;
        this.schedules = schedules;
    }

    @GetMapping
    @Operation(summary = "Hours and settings, with upcoming days off and the bookings still on them")
    ScheduleView get(@AuthenticationPrincipal Jwt jwt) {
        return schedules.get(current.require(jwt));
    }

    @PutMapping
    @Operation(summary = "Replace hours and settings",
            description = "Ranges may not overlap and must fit one slot. Days off do not cancel bookings on them. "
                    + "Send the version you read to refuse a save over a newer one.")
    ScheduleView save(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ScheduleRequest body) {
        return schedules.save(current.require(jwt), body);
    }
}

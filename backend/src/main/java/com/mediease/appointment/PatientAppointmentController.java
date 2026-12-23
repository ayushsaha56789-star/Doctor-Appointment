package com.mediease.appointment;

import com.mediease.appointment.AppointmentRepository.ListFilter;
import com.mediease.appointment.AppointmentService.Booked;
import com.mediease.appointment.AppointmentService.Caller;
import com.mediease.availability.Slot;
import com.mediease.patient.CurrentPatient;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import java.net.URI;
import java.time.LocalDate;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The signed-in patient's appointments: booking, the list, details, moving and cancelling. Only
 * the patient's own appointments (their family's included) are visible; any other id is 404.
 */
@RestController
@RequestMapping("/api/patient/appointments")
class PatientAppointmentController {

    private final AppointmentService appointments;
    private final CurrentPatient currentPatient;

    PatientAppointmentController(AppointmentService appointments, CurrentPatient currentPatient) {
        this.appointments = appointments;
        this.currentPatient = currentPatient;
    }

    /**
     * Books a visit: 201 with the appointment. Send an {@code Idempotency-Key} to retry safely; a
     * retry with the same key answers 200 with the appointment the first request made.
     */
    @PostMapping
    ResponseEntity<AppointmentView> book(@AuthenticationPrincipal Jwt jwt,
                                         @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
                                         @Valid @RequestBody BookingRequest body) {
        Booked booked = appointments.book(currentPatient.require(jwt), body, idempotencyKey);
        if (booked.replay()) {
            return ResponseEntity.ok(booked.appointment());
        }
        return ResponseEntity.created(URI.create("/api/patient/appointments/" + booked.appointment().id()))
                .body(booked.appointment());
    }

    /** Upcoming visits soonest first; past (and all) latest first. */
    @GetMapping
    AppointmentPage list(@AuthenticationPrincipal Jwt jwt,
                         @RequestParam(defaultValue = "upcoming")
                         @Pattern(regexp = Fields.SCOPE, message = "Choose upcoming, past or all.") String scope,
                         @RequestParam(defaultValue = "0") @Min(0) @Max(1000) int page,
                         @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
        return appointments.list(caller(jwt), new ListFilter(scope, null, null, page, size));
    }

    @GetMapping("/{id}")
    AppointmentView get(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return appointments.view(caller(jwt), id);
    }

    /** The doctor's slots on a date for moving this appointment; its own time counts as free. */
    @GetMapping("/{id}/slots")
    List<Slot> slots(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                     @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return appointments.rescheduleSlots(caller(jwt), id, date);
    }

    @PostMapping("/{id}/reschedule")
    AppointmentView reschedule(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                               @Valid @RequestBody RescheduleRequest body) {
        return appointments.reschedule(caller(jwt), id, body);
    }

    /** Cancels; the answer says how much was refunded (simulated). */
    @PostMapping("/{id}/cancel")
    CancelResult cancel(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                        @Valid @RequestBody ReasonRequest body) {
        return appointments.cancel(caller(jwt), id, body.reason());
    }

    private Caller caller(Jwt jwt) {
        return Caller.of(currentPatient.require(jwt));
    }
}

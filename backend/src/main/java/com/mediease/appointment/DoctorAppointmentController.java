package com.mediease.appointment;

import com.mediease.appointment.AppointmentRepository.ListFilter;
import com.mediease.appointment.AppointmentService.Caller;
import com.mediease.availability.Slot;
import com.mediease.doctor.CurrentDoctor;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import java.time.LocalDate;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The signed-in doctor's appointments and requests. Only their own appointments are visible; any
 * other id is 404. Pending requests are the list with {@code status=pending}.
 */
@RestController
@RequestMapping("/api/doctor/appointments")
class DoctorAppointmentController {

    private final AppointmentService appointments;
    private final CurrentDoctor currentDoctor;

    DoctorAppointmentController(AppointmentService appointments, CurrentDoctor currentDoctor) {
        this.appointments = appointments;
        this.currentDoctor = currentDoctor;
    }

    /** With {@code date}, that day's schedule in time order. */
    @GetMapping
    AppointmentPage list(@AuthenticationPrincipal Jwt jwt,
                         @RequestParam(defaultValue = "upcoming")
                         @Pattern(regexp = Fields.SCOPE, message = "Choose upcoming, past or all.") String scope,
                         @RequestParam(required = false)
                         @Pattern(regexp = Fields.STATUS, message = "Choose a known status.") String status,
                         @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
                         @RequestParam(defaultValue = "0") @Min(0) @Max(1000) int page,
                         @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
        return appointments.list(caller(jwt), new ListFilter(scope, status, date, page, size));
    }

    @GetMapping("/{id}")
    AppointmentView get(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return appointments.view(caller(jwt), id);
    }

    @GetMapping("/{id}/slots")
    List<Slot> slots(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                     @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return appointments.rescheduleSlots(caller(jwt), id, date);
    }

    @PostMapping("/{id}/accept")
    AppointmentView accept(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return appointments.accept(caller(jwt), id);
    }

    /** Declines a request; the patient sees the reason. */
    @PostMapping("/{id}/reject")
    AppointmentView reject(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                           @Valid @RequestBody ReasonRequest body) {
        return appointments.reject(caller(jwt), id, body.reason());
    }

    @PostMapping("/{id}/complete")
    AppointmentView complete(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return appointments.complete(caller(jwt), id);
    }

    @PostMapping("/{id}/no-show")
    AppointmentView noShow(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return appointments.noShow(caller(jwt), id);
    }

    @PostMapping("/{id}/reschedule")
    AppointmentView reschedule(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                               @Valid @RequestBody RescheduleRequest body) {
        return appointments.reschedule(caller(jwt), id, body);
    }

    /** Cancels with a full simulated refund of anything paid. */
    @PostMapping("/{id}/cancel")
    CancelResult cancel(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                        @Valid @RequestBody ReasonRequest body) {
        return appointments.cancel(caller(jwt), id, body.reason());
    }

    private Caller caller(Jwt jwt) {
        return Caller.of(currentDoctor.require(jwt));
    }
}

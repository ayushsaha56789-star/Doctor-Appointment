package com.mediease.admin;

import com.mediease.activity.ActivityLog.Actor;
import com.mediease.appointment.AppointmentService;
import com.mediease.appointment.AppointmentService.Caller;
import com.mediease.appointment.AppointmentView;
import com.mediease.appointment.CancelResult;
import com.mediease.appointment.ReasonRequest;
import com.mediease.common.error.ApiException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/appointments")
@Tag(name = "Admin appointments", description = "Every appointment: search, cancel with a refund, change the status, export.")
class AdminAppointmentController {

    static final int PAGE_SIZE = 12;
    /** Used when an admin cancels or declines without saying why, as the app's status menu does. */
    static final String POLICY_REASON = "Booking policy issue";

    private final CurrentAdmin current;
    private final AppointmentQueries queries;
    private final AppointmentService appointments;
    private final Csv csv;

    AdminAppointmentController(CurrentAdmin current, AppointmentQueries queries, AppointmentService appointments,
                               Csv csv) {
        this.current = current;
        this.queries = queries;
        this.appointments = appointments;
        this.csv = csv;
    }

    @GetMapping
    @Operation(summary = "Appointments, latest first",
            description = "Every word of q must appear in the booking code, patient, doctor or reason. A to before from is ignored. "
                    + "totalValue adds up the totals of every matching appointment; statuses counts every appointment.")
    AdminAppointmentPage list(@AuthenticationPrincipal Jwt jwt,
                              @RequestParam(required = false) String q,
                              @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                              @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                              @Parameter(description = "pending, confirmed, completed, cancelled, rejected or no-show")
                              @RequestParam(required = false) String status,
                              @Parameter(description = "A doctor id") @RequestParam(required = false) String doctor,
                              @Parameter(description = "A specialization id") @RequestParam(required = false) String spec,
                              @Parameter(description = "in-person or video") @RequestParam(required = false) String mode,
                              @RequestParam(defaultValue = "0") int page,
                              @Parameter(description = "1 to 100, 12 by default") @RequestParam(required = false) Integer size) {
        current.require(jwt);
        return queries.page(where(q, from, to, status, doctor, spec, mode), page, Paging.size(size, PAGE_SIZE));
    }

    @GetMapping("/export")
    @Operation(summary = "The filtered appointments as CSV", description = "The list's filters; at most 10,000 rows. The export is logged.")
    ResponseEntity<byte[]> export(@AuthenticationPrincipal Jwt jwt,
                                  @RequestParam(required = false) String q,
                                  @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                  @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                  @RequestParam(required = false) String status,
                                  @RequestParam(required = false) String doctor,
                                  @RequestParam(required = false) String spec,
                                  @RequestParam(required = false) String mode) {
        Actor actor = current.require(jwt);
        Map<String, String> specializations = queries.specializationNames();
        List<List<?>> rows = queries.list(where(q, from, to, status, doctor, spec, mode), Csv.MAX_ROWS, 0).stream()
                .<List<?>>map(a -> Arrays.asList(a.code(), a.date(), a.time(), a.patientName(),
                        a.doctorName(), specializations.getOrDefault(a.specializationId(), a.specializationId()),
                        a.hospitalName(), a.mode(), a.status(), a.paymentStatus(), a.fee(), a.platformFee(),
                        a.discount(), a.total(), a.reason(),
                        a.cancelReason() != null ? a.cancelReason() : a.rejectReason(), a.createdAt()))
                .toList();
        return csv.export(actor, "appointments", "Appointments",
                List.of("Code", "Date", "Time", "Patient", "Doctor", "Specialization", "Hospital", "Mode", "Status",
                        "Payment", "Fee", "Platform fee", "Discount", "Total", "Reason", "Cancel reason", "Booked"),
                rows);
    }

    @GetMapping("/{id}")
    @Operation(summary = "One appointment, with its history")
    AppointmentView get(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return appointments.view(Caller.admin(current.require(jwt)), id);
    }

    @PostMapping("/{id}/cancel")
    @Operation(summary = "Cancel an appointment",
            description = "A paid booking is refunded in full (simulated). The patient and the doctor are told why. "
                    + "One that has started or ended gets 409 not-active.")
    CancelResult cancel(@AuthenticationPrincipal Jwt jwt, @PathVariable String id, @Valid @RequestBody ReasonRequest body) {
        return appointments.cancel(Caller.admin(current.require(jwt)), id, body.reason());
    }

    @PatchMapping("/{id}/status")
    @Operation(summary = "Change an appointment's status",
            description = "confirmed accepts a request, rejected declines it, cancelled cancels with a full refund, completed "
                    + "and no-show close a visit that has started. Each follows the same rules as for the doctor, so a "
                    + "change that doesn't fit the appointment gets 409 not-active with the reason.")
    AppointmentView setStatus(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                              @Valid @RequestBody AppointmentStatusRequest body) {
        Caller admin = Caller.admin(current.require(jwt));
        String reason = body.reason() == null ? POLICY_REASON : body.reason();
        return switch (body.status()) {
            case "confirmed" -> appointments.accept(admin, id);
            case "rejected" -> appointments.reject(admin, id, reason);
            case "cancelled" -> appointments.cancel(admin, id, reason).appointment();
            case "completed" -> appointments.complete(admin, id);
            case "no-show" -> appointments.noShow(admin, id);
            default -> throw ApiException.invalidFields(
                    Map.of("status", "Choose confirmed, completed, cancelled, rejected or no-show."));
        };
    }

    private static Where where(String q, LocalDate from, LocalDate to, String status, String doctor, String spec,
                               String mode) {
        return AppointmentQueries.where(Filters.query(q), from, to,
                Filters.oneOf("status", status, AppointmentQueries.STATUSES), Filters.query(doctor), Filters.query(spec),
                Filters.oneOf("mode", mode, AppointmentQueries.MODES));
    }
}

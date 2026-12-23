package com.mediease.admin;

import com.mediease.activity.ActivityLog.Actor;
import com.mediease.common.time.ClinicTime;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/reports")
@Tag(name = "Admin reports", description = "Appointments and simulated revenue over a date range.")
class AdminReportController {

    private final CurrentAdmin current;
    private final ReportService reports;
    private final Csv csv;
    private final Clock clock;

    AdminReportController(CurrentAdmin current, ReportService reports, Csv csv, Clock clock) {
        this.current = current;
        this.reports = reports;
        this.csv = csv;
        this.clock = clock;
    }

    @GetMapping
    @Operation(summary = "Appointments by day, doctor or specialization",
            description = "By appointment date, at most 366 days; the last 30 days (India time) by default. "
                    + "Revenue is the total of paid appointments (simulated).")
    AdminReport report(@AuthenticationPrincipal Jwt jwt,
                       @Parameter(description = "day (default), doctor or spec") @RequestParam(required = false) String group,
                       @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                       @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        current.require(jwt);
        return build(group, from, to);
    }

    @GetMapping("/export")
    @Operation(summary = "The report as CSV",
            description = "Days with no appointments are left out, and a Total row ends the file. The export is logged.")
    ResponseEntity<byte[]> export(@AuthenticationPrincipal Jwt jwt,
                                  @RequestParam(required = false) String group,
                                  @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                  @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        Actor actor = current.require(jwt);
        AdminReport report = build(group, from, to);
        boolean byDay = "day".equals(report.group());
        List<List<?>> rows = new ArrayList<>();
        for (AdminReport.Row r : report.rows()) {
            if (!byDay || r.total() > 0) {
                rows.add(List.of(byDay ? r.key() : r.label().en(), r.total(), r.completed(), r.cancelled(), r.noShow(),
                        r.revenue()));
            }
        }
        if (!rows.isEmpty()) {
            AdminReport.Row t = report.totals();
            rows.add(List.of("Total", t.total(), t.completed(), t.cancelled(), t.noShow(), t.revenue()));
        }
        String label = switch (report.group()) {
            case "doctor" -> "Doctor";
            case "spec" -> "Specialization";
            default -> "Date";
        };
        return csv.export(actor, "report-by-" + report.group() + "-" + report.from() + "-to-" + report.to(),
                "Appointments report by " + report.group() + " (" + report.from() + " to " + report.to() + ")",
                List.of(label, "Appointments", "Completed", "Cancelled", "No-shows", "Revenue (simulated, INR)"), rows);
    }

    private AdminReport build(String group, LocalDate from, LocalDate to) {
        LocalDate today = ClinicTime.today(clock, ClinicTime.INDIA);
        LocalDate end = to == null ? (from == null ? today : from.plusDays(ReportService.DEFAULT_DAYS - 1L)) : to;
        LocalDate start = from == null ? end.minusDays(ReportService.DEFAULT_DAYS - 1L) : from;
        String by = Filters.oneOf("group", group, ReportService.GROUPS);
        return reports.report(by == null ? "day" : by, start, end);
    }
}

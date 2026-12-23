package com.mediease.admin;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The activity log: read and export only. It cannot be edited or cleared, here or in the database. */
@RestController
@RequestMapping("/api/admin/activity")
@Tag(name = "Admin activity", description = "The audit trail of what patients, doctors, admins and the system did.")
class AdminActivityController {

    private static final int PAGE_SIZE = 15;

    private final CurrentAdmin current;
    private final ActivityQueries queries;
    private final Csv csv;

    AdminActivityController(CurrentAdmin current, ActivityQueries queries, Csv csv) {
        this.current = current;
        this.queries = queries;
        this.csv = csv;
    }

    @GetMapping
    @Operation(summary = "The activity log, newest first, with counts per level",
            description = "Every word of q must appear in the action, target, details or actor. Pages count from 0.")
    AdminActivityPage list(@AuthenticationPrincipal Jwt jwt,
                           @Parameter(description = "info, warning or critical") @RequestParam(required = false) String level,
                           @Parameter(description = "patient, doctor, admin or system") @RequestParam(required = false) String role,
                           @Parameter(description = "A day in India time") @RequestParam(required = false)
                           @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate day,
                           @RequestParam(required = false) String q,
                           @RequestParam(defaultValue = "0") int page,
                           @Parameter(description = "1 to 100, 15 by default") @RequestParam(required = false) Integer size) {
        current.require(jwt);
        return queries.page(Filters.oneOf("level", level, ActivityQueries.LEVELS),
                Filters.oneOf("role", role, ActivityQueries.ROLES), day, Filters.query(q), page,
                Paging.size(size, PAGE_SIZE));
    }

    @GetMapping("/export")
    @Operation(summary = "The filtered activity log as CSV", description = "At most 10,000 rows, newest first. The export is logged.")
    ResponseEntity<byte[]> export(@AuthenticationPrincipal Jwt jwt,
                                  @RequestParam(required = false) String level,
                                  @RequestParam(required = false) String role,
                                  @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate day,
                                  @RequestParam(required = false) String q) {
        var actor = current.require(jwt);
        Where where = ActivityQueries.where(Filters.oneOf("role", role, ActivityQueries.ROLES), day, Filters.query(q))
                .and("level = :level", "level", Filters.oneOf("level", level, ActivityQueries.LEVELS));
        List<List<?>> rows = queries.list(where, Csv.MAX_ROWS, 0).stream()
                .<List<?>>map(a -> Arrays.asList(a.at().toString(), a.level(), a.action(), a.target(),
                        a.details(), a.actorName(), a.actorRole()))
                .toList();
        return csv.export(actor, "activity", "Activity log",
                List.of("When", "Level", "Action", "Target", "Details", "Actor", "Role"), rows);
    }
}

package com.mediease.admin;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/stats")
@Tag(name = "Admin dashboard", description = "Totals, charts, doctors waiting for approval and recent activity.")
class AdminStatsController {

    private final CurrentAdmin current;
    private final StatsService stats;

    AdminStatsController(CurrentAdmin current, StatsService stats) {
        this.current = current;
        this.stats = stats;
    }

    @GetMapping
    @Operation(summary = "The dashboard", description = "Days and weeks are India dates; weeks start on Monday. Revenue is simulated.")
    AdminStats stats(@AuthenticationPrincipal Jwt jwt) {
        current.require(jwt);
        return stats.stats();
    }
}

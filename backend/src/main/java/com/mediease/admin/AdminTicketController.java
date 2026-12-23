package com.mediease.admin;

import com.mediease.ticket.TicketDesk;
import com.mediease.ticket.TicketView;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/tickets")
@Tag(name = "Admin support", description = "Support tickets. No email is sent: support answers inside the app.")
class AdminTicketController {

    private final CurrentAdmin current;
    private final TicketQueries queries;
    private final TicketDesk desk;

    AdminTicketController(CurrentAdmin current, TicketQueries queries, TicketDesk desk) {
        this.current = current;
        this.queries = queries;
        this.desk = desk;
    }

    @GetMapping
    @Operation(summary = "Support tickets, open ones first",
            description = "Every word of q must appear in the reference, name, email, subject or message.")
    AdminTicketPage list(@AuthenticationPrincipal Jwt jwt,
                         @RequestParam(required = false) String q,
                         @Parameter(description = "open, in-progress or resolved") @RequestParam(required = false) String status,
                         @Parameter(description = "booking, payment, account, technical, feedback or other")
                         @RequestParam(required = false) String category,
                         @RequestParam(defaultValue = "0") int page,
                         @Parameter(description = "1 to 100, 12 by default") @RequestParam(required = false) Integer size) {
        current.require(jwt);
        Where where = TicketQueries.where(Filters.query(q), Filters.oneOf("status", status, TicketDesk.STATUSES),
                Filters.oneOf("category", category, TicketQueries.CATEGORIES));
        return queries.page(where, page, Paging.size(size, TicketQueries.PAGE_SIZE));
    }

    @PatchMapping("/{id}/status")
    @Operation(summary = "Move a ticket to open, in-progress or resolved", description = "The same status again changes nothing.")
    TicketView setStatus(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                         @Valid @RequestBody StatusRequest request) {
        desk.setStatus(current.require(jwt), id, request.status());
        return queries.get(id);
    }
}

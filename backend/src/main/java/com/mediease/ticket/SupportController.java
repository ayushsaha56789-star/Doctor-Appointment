package com.mediease.ticket;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The help page's contact form. No email is sent: the admins are notified in the app. */
@RestController
@RequestMapping("/api/support")
@Tag(name = "Support", description = "Support tickets from the help page.")
class SupportController {

    private final TicketService tickets;
    private final GuestTicketThrottle guests;

    SupportController(TicketService tickets, GuestTicketThrottle guests) {
        this.tickets = tickets;
        this.guests = guests;
    }

    @PostMapping("/tickets")
    @Operation(summary = "Send a message to support, signed in",
            description = "The ticket is linked to the account. At most 5 in 24 hours per account or email address.")
    ResponseEntity<TicketView> create(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody TicketRequest body) {
        return ResponseEntity.status(HttpStatus.CREATED).body(tickets.create(jwt.getSubject(), body));
    }

    @PostMapping("/guest-tickets")
    @Operation(summary = "Send a message to support without signing in",
            description = "No sign-in needed. At most 5 in 24 hours per email address, and 10 an hour per client address.")
    ResponseEntity<TicketView> createAsGuest(@Valid @RequestBody TicketRequest body, HttpServletRequest request) {
        guests.count(request.getRemoteAddr());
        return ResponseEntity.status(HttpStatus.CREATED).body(tickets.create(null, body));
    }

    @GetMapping("/tickets")
    @Operation(summary = "My tickets, newest first")
    List<TicketView> mine(@AuthenticationPrincipal Jwt jwt) {
        return tickets.mine(jwt.getSubject());
    }
}

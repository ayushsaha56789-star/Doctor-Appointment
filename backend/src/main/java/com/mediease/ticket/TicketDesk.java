package com.mediease.ticket;

import com.mediease.activity.ActivityLog;
import com.mediease.activity.ActivityLog.Actor;
import com.mediease.common.error.ApiException;
import com.mediease.ticket.TicketRepository.TicketRow;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Working through support tickets, for the admin pages. */
@Service
public class TicketDesk {

    public static final List<String> STATUSES = List.of("open", "in-progress", "resolved");

    private final TicketRepository repo;
    private final ActivityLog activity;
    private final Clock clock;

    TicketDesk(TicketRepository repo, ActivityLog activity, Clock clock) {
        this.repo = repo;
        this.activity = activity;
        this.clock = clock;
    }

    /** Sets a ticket's status; the same status again changes nothing. Logged as {@code ticket.<status>}. */
    @Transactional
    public void setStatus(Actor actor, String ticketId, String status) {
        if (!STATUSES.contains(status)) {
            throw ApiException.invalidFields(Map.of("status", "Choose open, in-progress or resolved."));
        }
        TicketRow ticket = repo.lock(ticketId)
                .orElseThrow(() -> ApiException.notFound("Ticket not found.", "टिकट नहीं मिला।"));
        if (ticket.view().status().equals(status)) {
            return;
        }
        repo.setStatus(ticketId, status, clock.instant());
        activity.record(actor, "ticket." + status, ticket.view().reference());
    }
}

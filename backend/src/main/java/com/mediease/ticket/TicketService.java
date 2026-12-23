package com.mediease.ticket;

import com.mediease.activity.ActivityLog;
import com.mediease.activity.ActivityLog.Actor;
import com.mediease.activity.ActivityLog.Level;
import com.mediease.common.api.L10n;
import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import com.mediease.common.error.RateLimitedException;
import com.mediease.common.id.Ids;
import com.mediease.notification.Notifications;
import com.mediease.notification.Notifications.Type;
import com.mediease.ticket.TicketRepository.Sender;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Messages to support from the help page, as the app's {@code support.service.ts} makes them: a
 * ticket with a "TKT-" reference, a notification for the admins and a line in the activity log.
 * No email is sent. A sender can open at most {@value #MAX_PER_DAY} tickets in 24 hours: a
 * signed-in sender is counted by account, and a guest by email address among guest tickets only.
 */
@Service
public class TicketService {

    static final int MAX_PER_DAY = 5;
    private static final Duration WINDOW = Duration.ofHours(24);

    /** How a guest appears in the activity log. */
    private static final Actor GUEST = new Actor("guest", "Guest", "system");

    private final TicketRepository repo;
    private final Notifications notifications;
    private final ActivityLog activity;
    private final Clock clock;

    TicketService(TicketRepository repo, Notifications notifications, ActivityLog activity, Clock clock) {
        this.repo = repo;
        this.notifications = notifications;
        this.activity = activity;
        this.clock = clock;
    }

    /** Opens a ticket; {@code userId} is the signed-in account, or null for a guest. */
    @Transactional
    public TicketView create(String userId, TicketRequest in) {
        Sender sender = userId == null ? null
                : repo.sender(userId).orElseThrow(() -> new ApiException(ErrorCode.SIGNED_OUT));
        repo.lockSender(sender != null ? "user:" + sender.id() : "email:" + in.email());
        Instant now = clock.instant();
        List<Instant> recent = repo.sentSince(in.email(), userId, now.minus(WINDOW));
        if (recent.size() >= MAX_PER_DAY) {
            Instant freeAt = recent.get(recent.size() - MAX_PER_DAY).plus(WINDOW);
            throw new RateLimitedException(Duration.between(now, freeAt), L10n.of(
                    "You have sent " + MAX_PER_DAY + " messages to support today. We will answer them; please wait before sending more.",
                    "आप आज सहायता को " + MAX_PER_DAY + " संदेश भेज चुके हैं। हम उनका जवाब देंगे; और भेजने से पहले कृपया रुकें।"));
        }
        TicketView ticket = new TicketView(Ids.newId("tkt"), newReference(), in.name(), in.email(), in.category(),
                in.subject(), in.message(), "open", now, now);
        repo.insert(ticket, userId);
        for (String admin : repo.admins()) {
            notifications.push(admin, Type.SYSTEM,
                    L10n.of("New support ticket " + ticket.reference(), "नया सहायता टिकट " + ticket.reference()),
                    L10n.of(in.name() + ": " + in.subject(), in.name() + ": " + in.subject()),
                    "/admin/activity");
        }
        Actor actor = sender == null ? GUEST : new Actor(sender.id(), sender.name(), sender.role());
        activity.record(actor, "ticket.created", ticket.reference(), in.subject(), Level.INFO);
        return ticket;
    }

    /** The account's tickets, newest first. Tickets sent as a guest are not linked to any account. */
    @Transactional(readOnly = true)
    public List<TicketView> mine(String userId) {
        return repo.forUser(userId);
    }

    private String newReference() {
        for (int attempt = 0; attempt < 5; attempt++) {
            String reference = Ids.ticketReference();
            if (!repo.referenceTaken(reference)) {
                return reference;
            }
        }
        throw new IllegalStateException("No free ticket reference after 5 tries");
    }
}

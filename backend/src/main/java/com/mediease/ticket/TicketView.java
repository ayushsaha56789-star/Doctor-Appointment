package com.mediease.ticket;

import java.time.Instant;

/**
 * A support ticket. No email is sent: support answers inside the app.
 *
 * @param reference shown to the sender, e.g. "TKT-7K2Q9M"
 * @param status    open, in-progress or resolved
 */
public record TicketView(String id, String reference, String name, String email, String category, String subject,
                         String message, String status, Instant createdAt, Instant updatedAt) {
}

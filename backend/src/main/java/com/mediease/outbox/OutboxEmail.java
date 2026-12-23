package com.mediease.outbox;

import java.time.Instant;

/**
 * An email that was recorded instead of sent, as stored: one-time links show {@link EmailOutbox#HIDDEN}.
 *
 * @param userId the account it is about, or null
 * @param kind   what it is about: {@code password-reset} or {@code password-changed}
 */
public record OutboxEmail(String id, String userId, String to, String kind, String subject, String body,
                          Instant createdAt) {
}

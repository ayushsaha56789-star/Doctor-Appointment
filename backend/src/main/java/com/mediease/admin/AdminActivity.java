package com.mediease.admin;

import java.time.Instant;

/**
 * One activity log entry: who did what to which target.
 *
 * @param actorRole {@code patient}, {@code doctor}, {@code admin} or {@code system}
 * @param level     {@code info}, {@code warning} or {@code critical}
 */
public record AdminActivity(String id, Instant at, String actorId, String actorName, String actorRole, String action,
                            String target, String details, String level) {
}

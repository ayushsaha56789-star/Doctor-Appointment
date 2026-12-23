package com.mediease.auth;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code mediease.password-reset.*}: forgotten-password links.
 *
 * @param ttl        how long a reset link works
 * @param maxPerHour reset links one account may be sent within an hour; further requests are
 *                   answered the same way but record nothing, so the form cannot flood an inbox
 */
@ConfigurationProperties("mediease.password-reset")
public record PasswordResetProperties(Duration ttl, int maxPerHour) {

    public PasswordResetProperties {
        ttl = ttl == null ? Duration.ofMinutes(30) : ttl;
        maxPerHour = maxPerHour <= 0 ? 3 : maxPerHour;
    }
}

package com.mediease.notification;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code mediease.notifications.*}: the live stream of notifications.
 *
 * @param heartbeat         how often a quiet stream sends a comment, so proxies do not close it as
 *                          idle; the account's status is checked at the same time
 * @param maxStreamsPerUser streams one account may have open at once (one per browser tab); a new
 *                          one beyond this ends the oldest
 */
@ConfigurationProperties("mediease.notifications")
public record NotificationProperties(Duration heartbeat, int maxStreamsPerUser) {

    public NotificationProperties {
        heartbeat = heartbeat == null ? Duration.ofSeconds(25) : heartbeat;
        maxStreamsPerUser = maxStreamsPerUser <= 0 ? 5 : maxStreamsPerUser;
    }
}

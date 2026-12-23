package com.mediease.assist;

import com.mediease.common.error.RateLimitedException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;

/**
 * Limits MediAssist messages to {@value #MAX_PER_MINUTE} a minute per account, or per client
 * address for guests, in memory (one backend instance). Plenty for a person typing; it stops a
 * script from using the endpoint as a free text service. Behind a proxy the address comes from
 * {@code X-Forwarded-For}, which a client can set, so for guests this is a brake.
 */
@Component
class AssistThrottle {

    static final int MAX_PER_MINUTE = 20;
    private static final Duration WINDOW = Duration.ofMinutes(1);
    private static final int SWEEP_ABOVE = 10_000;

    private record Window(Instant start, int count) {
    }

    private final Clock clock;
    private final Map<String, Window> windows = new ConcurrentHashMap<>();

    AssistThrottle(Clock clock) {
        this.clock = clock;
    }

    void account(String userId) {
        count("user:" + userId);
    }

    void guest(String address) {
        count("ip:" + address);
    }

    private void count(String key) {
        Instant now = clock.instant();
        Window window = windows.compute(key, (k, old) -> old == null || expired(old, now)
                ? new Window(now, 1)
                : new Window(old.start(), old.count() + 1));
        if (windows.size() > SWEEP_ABOVE) {
            windows.values().removeIf(w -> expired(w, now));
        }
        if (window.count() > MAX_PER_MINUTE) {
            throw new RateLimitedException(Duration.between(now, window.start().plus(WINDOW)), null);
        }
    }

    private static boolean expired(Window window, Instant now) {
        return !window.start().plus(WINDOW).isAfter(now);
    }
}

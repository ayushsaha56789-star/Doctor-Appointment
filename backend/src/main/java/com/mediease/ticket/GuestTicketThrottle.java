package com.mediease.ticket;

import com.mediease.common.error.RateLimitedException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;

/**
 * Limits guest tickets per client address, in memory (one backend instance): at most
 * {@value #MAX_PER_HOUR} an hour. Behind a proxy the address is the one the proxy saw (see
 * {@link com.mediease.common.web.ClientAddressFilter}), so a client cannot pick a new one per
 * request. Many people can share one address, so the per-email limit in {@link TicketService}
 * applies too.
 */
@Component
class GuestTicketThrottle {

    static final int MAX_PER_HOUR = 10;
    private static final Duration WINDOW = Duration.ofHours(1);
    private static final int SWEEP_ABOVE = 10_000;

    private record Window(Instant start, int count) {
    }

    private final Clock clock;
    private final Map<String, Window> windows = new ConcurrentHashMap<>();

    GuestTicketThrottle(Clock clock) {
        this.clock = clock;
    }

    void count(String address) {
        Instant now = clock.instant();
        Window window = windows.compute(address, (key, old) -> old == null || expired(old, now)
                ? new Window(now, 1)
                : new Window(old.start(), old.count() + 1));
        if (windows.size() > SWEEP_ABOVE) {
            windows.values().removeIf(w -> expired(w, now));
        }
        if (window.count() > MAX_PER_HOUR) {
            throw new RateLimitedException(Duration.between(now, window.start().plus(WINDOW)), null);
        }
    }

    private static boolean expired(Window window, Instant now) {
        return !window.start().plus(WINDOW).isAfter(now);
    }
}

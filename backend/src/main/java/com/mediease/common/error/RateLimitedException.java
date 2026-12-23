package com.mediease.common.error;

import com.mediease.common.api.L10n;
import java.time.Duration;
import java.util.Map;

/** 429 {@code rate-limited}, with how long to wait (sent as {@code Retry-After}, in seconds). */
public class RateLimitedException extends ApiException {

    private final long retryAfterSeconds;

    public RateLimitedException(Duration retryAfter, L10n message) {
        super(ErrorCode.RATE_LIMITED, message, Map.of());
        // Round up, so a client that waits exactly this long is allowed again.
        long millis = Math.max(0, retryAfter.toMillis());
        this.retryAfterSeconds = Math.max(1, (millis + 999) / 1000);
    }

    public long retryAfterSeconds() {
        return retryAfterSeconds;
    }
}

package com.mediease.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatNoException;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.mediease.common.error.RateLimitedException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class LoginThrottleTest {

    private final MovableClock clock = new MovableClock(Instant.parse("2026-12-01T10:00:00Z"));
    private final AuthProperties properties = new AuthProperties(null, null, null, true, 5, Duration.ofMinutes(10),
            Duration.ofMinutes(15), 3, Duration.ofMinutes(5));
    private final LoginThrottle throttle = new LoginThrottle(clock, properties);

    @Test
    void theFifthFailureLocksTheEmailForFifteenMinutes() {
        for (int i = 1; i <= 4; i++) {
            assertThat(throttle.recordFailure("a@example.com")).isEqualTo(new LoginThrottle.Failure(i, false));
        }
        assertThatNoException().isThrownBy(() -> throttle.checkEmail("a@example.com"));
        assertThat(throttle.recordFailure("a@example.com")).isEqualTo(new LoginThrottle.Failure(5, true));

        assertThatThrownBy(() -> throttle.checkEmail("a@example.com"))
                .isInstanceOfSatisfying(RateLimitedException.class,
                        ex -> assertThat(ex.retryAfterSeconds()).isEqualTo(15 * 60));
        assertThatNoException().isThrownBy(() -> throttle.checkEmail("b@example.com"));

        clock.advance(Duration.ofMinutes(14));
        assertThatThrownBy(() -> throttle.checkEmail("a@example.com")).isInstanceOf(RateLimitedException.class);
        clock.advance(Duration.ofMinutes(1));
        assertThatNoException().isThrownBy(() -> throttle.checkEmail("a@example.com"));
        // After the lock, counting starts again.
        assertThat(throttle.recordFailure("a@example.com")).isEqualTo(new LoginThrottle.Failure(1, false));
    }

    @Test
    void failuresOutsideTheWindowAreForgotten() {
        for (int i = 0; i < 4; i++) {
            throttle.recordFailure("a@example.com");
        }
        clock.advance(Duration.ofMinutes(10));
        assertThat(throttle.recordFailure("a@example.com")).isEqualTo(new LoginThrottle.Failure(1, false));
    }

    @Test
    void aSuccessfulSignInClearsTheCount() {
        for (int i = 0; i < 4; i++) {
            throttle.recordFailure("a@example.com");
        }
        throttle.recordSuccess("a@example.com");
        assertThat(throttle.recordFailure("a@example.com")).isEqualTo(new LoginThrottle.Failure(1, false));
    }

    @Test
    void oneAddressGetsALimitedNumberOfAttempts() {
        for (int i = 0; i < 3; i++) {
            throttle.countAttempt("203.0.113.7");
        }
        assertThatThrownBy(() -> throttle.countAttempt("203.0.113.7"))
                .isInstanceOfSatisfying(RateLimitedException.class,
                        ex -> assertThat(ex.retryAfterSeconds()).isEqualTo(5 * 60));
        assertThatNoException().isThrownBy(() -> throttle.countAttempt("203.0.113.8"));

        clock.advance(Duration.ofMinutes(5));
        assertThatNoException().isThrownBy(() -> throttle.countAttempt("203.0.113.7"));
    }

    private static final class MovableClock extends Clock {

        private Instant now;

        MovableClock(Instant now) {
            this.now = now;
        }

        void advance(Duration duration) {
            now = now.plus(duration);
        }

        @Override
        public Instant instant() {
            return now;
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }
    }
}

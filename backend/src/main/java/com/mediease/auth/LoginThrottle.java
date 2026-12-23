package com.mediease.auth;

import com.mediease.common.api.L10n;
import com.mediease.common.error.RateLimitedException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;

/**
 * Limits sign-in attempts, in memory (one backend instance):
 * <ul>
 *   <li>Per email: after {@code maxFailedLogins} wrong passwords within {@code failureWindow}, the
 *       email is locked for {@code lockout}, even for the right password. This applies whether or
 *       not an account uses the email, so the answer does not reveal which emails are registered.</li>
 *   <li>Per client address: at most {@code maxAttemptsPerIp} sign-in and registration attempts per
 *       {@code ipWindow}. Behind a proxy the address is the one the proxy saw (see
 *       {@code ClientAddressFilter}). Addresses are cheap to change, so this limit is a brake; the
 *       per-email lock is the real protection.</li>
 * </ul>
 */
@Component
class LoginThrottle {

    /** Above this many tracked keys, expired entries are swept out. */
    private static final int SWEEP_ABOVE = 10_000;

    private final Clock clock;
    private final AuthProperties properties;
    private final Map<String, Failures> failures = new ConcurrentHashMap<>();
    private final Map<String, Attempts> attempts = new ConcurrentHashMap<>();

    LoginThrottle(Clock clock, AuthProperties properties) {
        this.clock = clock;
        this.properties = properties;
    }

    private record Failures(Instant windowStart, int count, Instant lockedUntil) {
    }

    private record Attempts(Instant windowStart, int count) {
    }

    /** The result of a failed sign-in: how many in the current window, and whether it just locked the email. */
    record Failure(int count, boolean lockedNow) {
    }

    /** Refuses a sign-in for an email that is locked. */
    void checkEmail(String email) {
        Failures state = failures.get(email);
        Instant now = clock.instant();
        if (state != null && state.lockedUntil() != null && state.lockedUntil().isAfter(now)) {
            Duration wait = Duration.between(now, state.lockedUntil());
            long minutes = Math.max(1, (wait.toSeconds() + 59) / 60);
            throw new RateLimitedException(wait, L10n.of(
                    "Too many failed sign-ins for this account. Try again in " + minutes + " minutes.",
                    "इस खाते में बहुत ज़्यादा गलत लॉग इन हुए। " + minutes + " मिनट बाद फिर कोशिश करें।"));
        }
    }

    /** Counts a sign-in or registration attempt from a client address; refuses it over the limit. */
    void countAttempt(String address) {
        Instant now = clock.instant();
        Attempts state = attempts.compute(address, (key, old) -> old == null || expired(old, now)
                ? new Attempts(now, 1)
                : new Attempts(old.windowStart(), old.count() + 1));
        sweep(now);
        if (state.count() > properties.maxAttemptsPerIp()) {
            throw new RateLimitedException(Duration.between(now, state.windowStart().plus(properties.ipWindow())), null);
        }
    }

    Failure recordFailure(String email) {
        Instant now = clock.instant();
        Failures state = failures.compute(email, (key, old) -> {
            if (old == null || expired(old, now)) {
                return lockIfReached(new Failures(now, 1, null), now);
            }
            return lockIfReached(new Failures(old.windowStart(), old.count() + 1, old.lockedUntil()), now);
        });
        sweep(now);
        return new Failure(state.count(), state.count() == properties.maxFailedLogins());
    }

    void recordSuccess(String email) {
        failures.remove(email);
    }

    private Failures lockIfReached(Failures state, Instant now) {
        return state.lockedUntil() == null && state.count() >= properties.maxFailedLogins()
                ? new Failures(state.windowStart(), state.count(), now.plus(properties.lockout()))
                : state;
    }

    private boolean expired(Failures state, Instant now) {
        return state.lockedUntil() != null
                ? !state.lockedUntil().isAfter(now)
                : !state.windowStart().plus(properties.failureWindow()).isAfter(now);
    }

    private boolean expired(Attempts state, Instant now) {
        return !state.windowStart().plus(properties.ipWindow()).isAfter(now);
    }

    private void sweep(Instant now) {
        if (failures.size() > SWEEP_ABOVE) {
            failures.values().removeIf(state -> expired(state, now));
        }
        if (attempts.size() > SWEEP_ABOVE) {
            attempts.values().removeIf(state -> expired(state, now));
        }
    }
}

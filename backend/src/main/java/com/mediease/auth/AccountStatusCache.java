package com.mediease.auth;

import java.time.Duration;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;

/**
 * Each account's role, status and token version, checked on every authenticated request so a
 * suspended account, or an access token issued before the password last changed, is refused at
 * once rather than when the token runs out. Kept for a few seconds to spare the database;
 * whatever changes one of them calls {@link #evict} once its transaction has committed.
 */
@Component
public class AccountStatusCache {

    /** The access-token claim that holds the account's token version. */
    public static final String TOKEN_VERSION = "tv";

    private static final long TTL_NANOS = Duration.ofSeconds(10).toNanos();
    private static final int SWEEP_ABOVE = 10_000;

    private final JdbcClient jdbc;
    private final Map<String, Entry> entries = new ConcurrentHashMap<>();
    /** Goes up on every eviction, so a value read while one happens is not kept. */
    private final AtomicLong evictions = new AtomicLong();

    AccountStatusCache(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Role, status and token version of an account.
     *
     * @param tokenVersion the version its access tokens must carry; a new password adds one
     */
    public record Standing(String role, String status, int tokenVersion) {

        public boolean active() {
            return Account.ACTIVE.equals(status);
        }

        /** Whether an access token with this role and token version belongs to the account as it stands. */
        public boolean issuedFor(String tokenRole, int tokenVersion) {
            return role.equals(tokenRole) && this.tokenVersion == tokenVersion;
        }
    }

    private record Entry(Optional<Standing> standing, long loadedAt) {
    }

    /** The token version an access token carries. Tokens issued before versions existed count as 0. */
    public static int tokenVersion(Jwt jwt) {
        return jwt.getClaims().get(TOKEN_VERSION) instanceof Number version ? version.intValue() : 0;
    }

    /** Empty when no account has this id. */
    public Optional<Standing> standing(String userId) {
        long now = System.nanoTime();
        Entry entry = entries.get(userId);
        if (entry != null && now - entry.loadedAt() <= TTL_NANOS) {
            return entry.standing();
        }
        if (entries.size() > SWEEP_ABOVE) {
            entries.values().removeIf(e -> now - e.loadedAt() > TTL_NANOS);
        }
        long seen = evictions.get();
        Entry loaded = new Entry(load(userId), now);
        entries.put(userId, loaded);
        if (evictions.get() != seen) {
            // Something changed while this was read, so it may already be out of date: use it this once only.
            entries.remove(userId, loaded);
        }
        return loaded.standing();
    }

    public void evict(String userId) {
        evictions.incrementAndGet();
        entries.remove(userId);
    }

    private Optional<Standing> load(String userId) {
        return jdbc.sql("select role, status, token_version from users where id = :id")
                .param("id", userId)
                .query((rs, row) -> new Standing(rs.getString("role"), rs.getString("status"),
                        rs.getInt("token_version")))
                .optional();
    }
}

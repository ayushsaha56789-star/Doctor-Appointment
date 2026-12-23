package com.mediease.auth;

import java.time.Duration;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Each account's role and status, checked on every authenticated request so a suspended account
 * is refused at once rather than when its access token runs out. Kept for a few seconds to spare
 * the database; whatever changes a role or status calls {@link #evict}.
 */
@Component
public class AccountStatusCache {

    private static final long TTL_NANOS = Duration.ofSeconds(10).toNanos();
    private static final int SWEEP_ABOVE = 10_000;

    private final JdbcClient jdbc;
    private final Map<String, Entry> entries = new ConcurrentHashMap<>();

    AccountStatusCache(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Role and status of an account. */
    public record Standing(String role, String status) {

        public boolean active() {
            return Account.ACTIVE.equals(status);
        }
    }

    private record Entry(Optional<Standing> standing, long loadedAt) {
    }

    /** Empty when no account has this id. */
    public Optional<Standing> standing(String userId) {
        long now = System.nanoTime();
        Entry entry = entries.get(userId);
        if (entry == null || now - entry.loadedAt() > TTL_NANOS) {
            if (entries.size() > SWEEP_ABOVE) {
                entries.values().removeIf(e -> now - e.loadedAt() > TTL_NANOS);
            }
            entry = new Entry(load(userId), now);
            entries.put(userId, entry);
        }
        return entry.standing();
    }

    public void evict(String userId) {
        entries.remove(userId);
    }

    private Optional<Standing> load(String userId) {
        return jdbc.sql("select role, status from users where id = :id")
                .param("id", userId)
                .query((rs, row) -> new Standing(rs.getString("role"), rs.getString("status")))
                .optional();
    }
}

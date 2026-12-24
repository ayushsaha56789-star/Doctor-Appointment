package com.mediease.auth;

import com.mediease.common.db.Rows;
import com.mediease.common.id.Ids;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * One-time password-reset tokens ({@code password_reset_tokens}). A token is 32 random bytes;
 * only its SHA-256 hash is stored, so the table cannot be used to reset a password. A token works
 * once, until it expires, and only while it is the account's newest: asking for another link ends
 * the earlier ones.
 */
@Repository
class PasswordResets {

    private static final SecureRandom RANDOM = new SecureRandom();
    /** Used and expired tokens are kept this long, then deleted. */
    private static final Duration KEEP = Duration.ofDays(1);

    private final JdbcClient jdbc;
    private final PasswordResetProperties properties;
    private final Clock clock;

    PasswordResets(JdbcClient jdbc, PasswordResetProperties properties, Clock clock) {
        this.jdbc = jdbc;
        this.properties = properties;
        this.clock = clock;
    }

    /** A new token, given out once in the reset link. */
    record Issued(String token, Instant expiresAt) {
    }

    /** Issues a token for the account and ends its earlier ones. */
    Issued issue(String userId) {
        return issue(userId, properties.ttl());
    }

    /** Issues a token that works for {@code validFor}, such as a new doctor's invitation, and ends the earlier ones. */
    Issued issue(String userId, Duration validFor) {
        Instant now = clock.instant();
        jdbc.sql("delete from password_reset_tokens where expires_at < :cutoff")
                .param("cutoff", Rows.timestamp(now.minus(KEEP))).update();
        endAll(userId);
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Instant expiresAt = now.plus(validFor);
        jdbc.sql("""
                        insert into password_reset_tokens (id, user_id, token_hash, created_at, expires_at)
                        values (:id, :user, :hash, :now, :expires)
                        """)
                .param("id", Ids.newId("pr")).param("user", userId).param("hash", RefreshTokens.hash(token))
                .param("now", Rows.timestamp(now)).param("expires", Rows.timestamp(expiresAt))
                .update();
        return new Issued(token, expiresAt);
    }

    /**
     * Uses a token: the account it belongs to, if it is unused and has not expired. Marking it used
     * is one statement, so two requests with the same token cannot both succeed.
     */
    Optional<String> consume(String token) {
        Instant now = clock.instant();
        return jdbc.sql("""
                        update password_reset_tokens set used_at = :now
                        where token_hash = :hash and used_at is null and expires_at > :now
                        returning user_id
                        """)
                .param("now", Rows.timestamp(now)).param("hash", RefreshTokens.hash(token))
                .query(String.class).optional();
    }

    /** Ends every unused token of the account. */
    void endAll(String userId) {
        jdbc.sql("update password_reset_tokens set used_at = :now where user_id = :user and used_at is null")
                .param("now", Rows.timestamp(clock.instant())).param("user", userId).update();
    }

    /** How many tokens the account was given since {@code since}. */
    int issuedSince(String userId, Instant since) {
        return jdbc.sql("select count(*) from password_reset_tokens where user_id = :user and created_at > :since")
                .param("user", userId).param("since", Rows.timestamp(since)).query(Integer.class).single();
    }
}

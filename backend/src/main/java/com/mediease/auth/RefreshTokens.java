package com.mediease.auth;

import com.mediease.common.id.Ids;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * The refresh tokens behind the sign-in cookie ({@code refresh_tokens}). A token is 32 random
 * bytes; only its SHA-256 hash is stored, so a copy of the database cannot be used to sign in.
 */
@Component
class RefreshTokens {

    private static final SecureRandom RANDOM = new SecureRandom();
    /** Expired tokens are kept this long after expiry, then deleted the next time their user signs in. */
    private static final Duration KEEP_EXPIRED = Duration.ofDays(1);

    private final JdbcClient jdbc;
    private final Clock clock;
    private final AuthProperties properties;

    RefreshTokens(JdbcClient jdbc, Clock clock, AuthProperties properties) {
        this.jdbc = jdbc;
        this.clock = clock;
        this.properties = properties;
    }

    /** A token just handed out: {@code token} goes into the cookie and is not stored. */
    record Issued(String id, String token, String familyId, boolean remember, Instant expiresAt) {
    }

    /** A stored token, looked up by the value a client presented. */
    record Stored(String id, String userId, String familyId, boolean remember, Instant expiresAt, Instant usedAt,
                  Instant revokedAt) {
    }

    /** What presenting a token amounts to. */
    enum Verdict {
        /** Unknown, expired or revoked: the client must sign in again. */
        INVALID,
        /** Valid and not yet used: rotate it. */
        FRESH,
        /** Already rotated a moment ago (two tabs refreshing at once): give this client a token too. */
        JUST_ROTATED,
        /** Rotated a while ago and presented again: it was copied. Revoke its family. */
        REUSED
    }

    /** Starts a new sign-in (a new family) for a user. */
    Issued startFamily(String userId, boolean remember) {
        return insert(userId, Ids.newId("rf"), remember, clock.instant());
    }

    Optional<Stored> find(String token) {
        if (token == null || token.isBlank() || token.length() > 100) {
            return Optional.empty();
        }
        return jdbc.sql("""
                        select id, user_id, family_id, remember, expires_at, used_at, revoked_at
                        from refresh_tokens where token_hash = :hash
                        """)
                .param("hash", hash(token))
                .query(RefreshTokens::map)
                .optional();
    }

    Verdict judge(Stored stored) {
        Instant now = clock.instant();
        if (stored.revokedAt() != null || !stored.expiresAt().isAfter(now)) {
            return Verdict.INVALID;
        }
        if (stored.usedAt() == null) {
            return Verdict.FRESH;
        }
        return stored.usedAt().plus(properties.reuseGrace()).isAfter(now) ? Verdict.JUST_ROTATED : Verdict.REUSED;
    }

    /**
     * Swaps {@code stored} for a new token in the same family. Each swap restarts the sign-in's
     * lifetime, so an account in use stays signed in. Returns empty when the family was revoked
     * meanwhile. Call inside a transaction.
     */
    Optional<Issued> rotate(Stored stored) {
        Instant now = clock.instant();
        // Marking is atomic: of two requests racing with one token, only one marks it.
        int marked = jdbc.sql("""
                        update refresh_tokens set used_at = :now
                        where id = :id and used_at is null and revoked_at is null
                        """)
                .param("now", Timestamp.from(now)).param("id", stored.id())
                .update();
        if (marked == 0) {
            // Already rotated (by a racing request, or within the grace period) or revoked meanwhile.
            boolean revoked = jdbc.sql("select revoked_at is not null from refresh_tokens where id = :id")
                    .param("id", stored.id()).query(Boolean.class).single();
            if (revoked) {
                return Optional.empty();
            }
        }
        Issued next = insert(stored.userId(), stored.familyId(), stored.remember(), now);
        if (marked == 1) {
            jdbc.sql("update refresh_tokens set replaced_by = :next where id = :id")
                    .param("next", next.id()).param("id", stored.id()).update();
        }
        return Optional.of(next);
    }

    void revokeFamily(String familyId) {
        jdbc.sql("update refresh_tokens set revoked_at = :now where family_id = :family and revoked_at is null")
                .param("now", Timestamp.from(clock.instant())).param("family", familyId).update();
    }

    /** Signs a user out everywhere, except the sign-in {@code keepFamilyId} (may be null). */
    void revokeAllFor(String userId, String keepFamilyId) {
        jdbc.sql("""
                        update refresh_tokens set revoked_at = :now
                        where user_id = :user and revoked_at is null and family_id is distinct from cast(:keep as varchar)
                        """)
                .param("now", Timestamp.from(clock.instant())).param("user", userId).param("keep", keepFamilyId)
                .update();
    }

    void deleteExpired(String userId) {
        jdbc.sql("delete from refresh_tokens where user_id = :user and expires_at < :cutoff")
                .param("user", userId).param("cutoff", Timestamp.from(clock.instant().minus(KEEP_EXPIRED))).update();
    }

    private Issued insert(String userId, String familyId, boolean remember, Instant now) {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Instant expiresAt = now.plus(properties.refreshTtl(remember));
        String id = Ids.newId("rt");
        jdbc.sql("""
                        insert into refresh_tokens (id, user_id, family_id, token_hash, remember, created_at, expires_at)
                        values (:id, :user, :family, :hash, :remember, :now, :expires)
                        """)
                .param("id", id).param("user", userId).param("family", familyId)
                .param("hash", hash(token)).param("remember", remember)
                .param("now", Timestamp.from(now)).param("expires", Timestamp.from(expiresAt))
                .update();
        return new Issued(id, token, familyId, remember, expiresAt);
    }

    static String hash(String token) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.US_ASCII));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is not available", e);
        }
    }

    private static Stored map(ResultSet rs, int row) throws SQLException {
        return new Stored(rs.getString("id"), rs.getString("user_id"), rs.getString("family_id"),
                rs.getBoolean("remember"), AccountRepository.instant(rs, "expires_at"),
                AccountRepository.instant(rs, "used_at"), AccountRepository.instant(rs, "revoked_at"));
    }
}

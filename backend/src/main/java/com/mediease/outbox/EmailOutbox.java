package com.mediease.outbox;

import com.mediease.common.db.Rows;
import com.mediease.common.id.Ids;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * The emails MediEase would send, kept in the {@code email_outbox} table instead. Nothing is sent:
 * there is no mail server, and the demo must not need one. One-time secrets in an email (a reset
 * link's token) are replaced by {@link #HIDDEN} in the stored copy, so the outbox cannot be used
 * to take over an account. Emails are kept for {@link #KEEP} days.
 */
@Component
public class EmailOutbox {

    private static final Logger log = LoggerFactory.getLogger(EmailOutbox.class);

    /** Stands in for a secret in the stored copy of an email. */
    public static final String HIDDEN = "[hidden]";
    static final Duration KEEP = Duration.ofDays(30);

    private final JdbcClient jdbc;
    private final MailProperties properties;
    private final Clock clock;

    EmailOutbox(JdbcClient jdbc, MailProperties properties, Clock clock) {
        this.jdbc = jdbc;
        this.properties = properties;
        this.clock = clock;
    }

    /**
     * Records an email to {@code to}; {@code userId} is the account it is about, or null. Each of
     * {@code secrets} is hidden in the stored copy. Runs in the caller's transaction, so an email
     * about something that fails is not kept.
     */
    public void record(String userId, String to, String kind, String subject, String body, String... secrets) {
        String stored = body;
        for (String secret : secrets) {
            stored = stored.replace(secret, HIDDEN);
        }
        Instant now = clock.instant();
        String id = Ids.newId("em");
        jdbc.sql("""
                        insert into email_outbox (id, user_id, to_address, kind, subject, body, created_at)
                        values (:id, :user, :to, :kind, :subject, :body, :now)
                        """)
                .param("id", id).param("user", userId).param("to", to).param("kind", kind)
                .param("subject", subject).param("body", stored).param("now", Rows.timestamp(now))
                .update();
        jdbc.sql("delete from email_outbox where created_at < :cutoff")
                .param("cutoff", Rows.timestamp(now.minus(KEEP))).update();
        afterCommit(() -> {
            if (properties.logFull()) {
                log.info("Email recorded in the outbox, NOT sent ({}, {}), to {}\nSubject: {}\n\n{}",
                        kind, id, to, subject, body);
            } else {
                log.info("Email recorded in the outbox, not sent: {} ({})", kind, id);
            }
        });
    }

    /** The outbox, newest first, as stored (secrets hidden). */
    List<OutboxEmail> page(String kind, int page, int size) {
        return jdbc.sql("""
                        select id, user_id, to_address, kind, subject, body, created_at from email_outbox
                        where cast(:kind as varchar) is null or kind = :kind
                        order by created_at desc, id desc
                        limit :size offset :offset
                        """)
                .param("kind", kind).param("size", size).param("offset", page * size)
                .query((rs, row) -> new OutboxEmail(rs.getString("id"), rs.getString("user_id"),
                        rs.getString("to_address"), rs.getString("kind"), rs.getString("subject"),
                        rs.getString("body"), Rows.instant(rs, "created_at")))
                .list();
    }

    int count(String kind) {
        return jdbc.sql("select count(*) from email_outbox where cast(:kind as varchar) is null or kind = :kind")
                .param("kind", kind).query(Integer.class).single();
    }

    private static void afterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }
}

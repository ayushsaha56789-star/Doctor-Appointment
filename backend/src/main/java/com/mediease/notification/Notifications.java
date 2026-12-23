package com.mediease.notification;

import com.mediease.common.api.L10n;
import com.mediease.common.id.Ids;
import java.sql.Timestamp;
import java.time.Clock;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Adds in-app notifications (the {@code notifications} table), the same shape as the prototype's
 * {@code NotificationService.push}. Nothing is sent by email or SMS. Reading them, unread counts
 * and live updates come in phase B8.
 */
@Component
public class Notifications {

    public enum Type {
        APPOINTMENT("appointment"), REQUEST("request"), REMINDER("reminder"), PAYMENT("payment"),
        PRESCRIPTION("prescription"), RECORD("record"), REVIEW("review"), ACCOUNT("account"), SYSTEM("system");

        private final String value;

        Type(String value) {
            this.value = value;
        }
    }

    private final JdbcClient jdbc;
    private final JsonMapper mapper;
    private final Clock clock;

    Notifications(JdbcClient jdbc, JsonMapper mapper, Clock clock) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.clock = clock;
    }

    /** A normal-priority notification for an account. */
    public void push(String userId, Type type, L10n title, L10n body, String link) {
        push(userId, type, title, body, link, false);
    }

    /** A notification for an account; {@code high} marks it as needing attention. */
    public void push(String userId, Type type, L10n title, L10n body, String link, boolean high) {
        jdbc.sql("""
                        insert into notifications (id, user_id, type, title, body, created_at, read, link, priority)
                        values (:id, :user, :type, cast(:title as jsonb), cast(:body as jsonb), :at, false, :link, :priority)
                        """)
                .param("id", Ids.newId("n"))
                .param("user", userId)
                .param("type", type.value)
                .param("title", mapper.writeValueAsString(title))
                .param("body", mapper.writeValueAsString(body))
                .param("at", Timestamp.from(clock.instant()))
                .param("link", link)
                .param("priority", high ? "high" : "normal")
                .update();
    }
}

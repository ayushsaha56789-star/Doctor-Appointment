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
 * {@code NotificationService.push}, and sends each to the account's open streams once the
 * transaction commits ({@link NotificationStreams}). Nothing is sent by email or SMS.
 */
@Component
public class Notifications {

    public enum Type {
        APPOINTMENT("appointment"), REQUEST("request"), REMINDER("reminder"), MEDICINE("medicine"),
        PAYMENT("payment"), PRESCRIPTION("prescription"), RECORD("record"), REVIEW("review"), ACCOUNT("account"),
        SYSTEM("system");

        /** Every value, for a request parameter's pattern; the empty string is no filter. */
        public static final String PATTERN =
                "|appointment|request|reminder|medicine|payment|prescription|record|review|account|system";

        private final String value;

        Type(String value) {
            this.value = value;
        }

        public String value() {
            return value;
        }
    }

    private final JdbcClient jdbc;
    private final JsonMapper mapper;
    private final NotificationStreams streams;
    private final Clock clock;

    Notifications(JdbcClient jdbc, JsonMapper mapper, NotificationStreams streams, Clock clock) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.streams = streams;
        this.clock = clock;
    }

    /** A normal-priority notification for an account. */
    public void push(String userId, Type type, L10n title, L10n body, String link) {
        push(userId, type, title, body, link, false);
    }

    /** A notification for an account; {@code high} marks it as needing attention. */
    public void push(String userId, Type type, L10n title, L10n body, String link, boolean high) {
        NotificationView view = new NotificationView(Ids.newId("n"), type.value, title, body, clock.instant(), false,
                link, high ? "high" : "normal");
        jdbc.sql("""
                        insert into notifications (id, user_id, type, title, body, created_at, read, link, priority)
                        values (:id, :user, :type, cast(:title as jsonb), cast(:body as jsonb), :at, false, :link, :priority)
                        """)
                .param("id", view.id())
                .param("user", userId)
                .param("type", view.type())
                .param("title", mapper.writeValueAsString(title))
                .param("body", mapper.writeValueAsString(body))
                .param("at", Timestamp.from(view.createdAt()))
                .param("link", link)
                .param("priority", view.priority())
                .update();
        streams.added(userId, view);
    }
}

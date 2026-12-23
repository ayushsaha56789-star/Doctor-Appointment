package com.mediease.activity;

import com.mediease.common.id.Ids;
import java.sql.Timestamp;
import java.time.Clock;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Writes the audit trail that admins read (the {@code activity_log} table), in the same shape as
 * the prototype's {@code db.log(...)}: who did what to which target.
 */
@Component
public class ActivityLog {

    public enum Level {
        INFO, WARNING, CRITICAL;

        String value() {
            return name().toLowerCase();
        }
    }

    /** Who acted: a user, or the system itself. */
    public record Actor(String id, String name, String role) {

        public static final Actor SYSTEM = new Actor("system", "MediEase", "system");
    }

    private final JdbcClient jdbc;
    private final Clock clock;

    public ActivityLog(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    public void record(Actor actor, String action, String target) {
        record(actor, action, target, null, Level.INFO);
    }

    public void record(Actor actor, String action, String target, String details, Level level) {
        jdbc.sql("""
                        insert into activity_log (id, at, actor_id, actor_name, actor_role, action, target, details, level)
                        values (:id, :at, :actorId, :actorName, :actorRole, :action, :target, :details, :level)
                        """)
                .param("id", Ids.newId("act"))
                .param("at", Timestamp.from(clock.instant()))
                .param("actorId", actor.id())
                .param("actorName", actor.name())
                .param("actorRole", actor.role())
                .param("action", action)
                .param("target", truncate(target, 200))
                .param("details", truncate(details, 500))
                .param("level", level.value())
                .update();
    }

    private static String truncate(String value, int max) {
        return value == null || value.length() <= max ? value : value.substring(0, max);
    }
}

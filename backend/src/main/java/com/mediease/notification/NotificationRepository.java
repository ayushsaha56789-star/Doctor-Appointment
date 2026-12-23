package com.mediease.notification;

import com.mediease.common.api.L10n;
import com.mediease.common.db.DbJson;
import com.mediease.common.db.Rows;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Reads and changes the {@code notifications} of one account. Every query is limited to that account. */
@Repository
class NotificationRepository {

    private static final String FILTER = """
             where user_id = :user
               and (:unreadOnly = false or not read)
               and (cast(:type as varchar) is null or type = :type)
            """;

    private final JdbcClient jdbc;
    private final DbJson json;

    NotificationRepository(JdbcClient jdbc, DbJson json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    /** What to list: unread ones only or all, and one type or every type (null). */
    record Filter(boolean unreadOnly, String type) {
    }

    /** Notifications of one type: how many, and how many of them are unread. */
    record Tally(String type, int all, int unread) {
    }

    List<NotificationView> page(String userId, Filter filter, int page, int size) {
        return jdbc.sql("""
                        select id, type, title, body, created_at, read, link, priority
                        from notifications
                        """ + FILTER + """
                        order by created_at desc, id desc
                        limit :size offset :offset
                        """)
                .param("user", userId).param("unreadOnly", filter.unreadOnly()).param("type", filter.type())
                .param("size", size).param("offset", page * size)
                .query(this::map)
                .list();
    }

    int count(String userId, Filter filter) {
        return jdbc.sql("select count(*) from notifications" + FILTER)
                .param("user", userId).param("unreadOnly", filter.unreadOnly()).param("type", filter.type())
                .query(Integer.class).single();
    }

    List<Tally> tally(String userId) {
        return jdbc.sql("""
                        select type, count(*) as all_count, count(*) filter (where not read) as unread_count
                        from notifications where user_id = :user
                        group by type
                        """)
                .param("user", userId)
                .query((rs, row) -> new Tally(rs.getString("type"), rs.getInt("all_count"), rs.getInt("unread_count")))
                .list();
    }

    int unreadCount(String userId) {
        return jdbc.sql("select count(*) from notifications where user_id = :user and not read")
                .param("user", userId).query(Integer.class).single();
    }

    /** False when the account has no such notification. */
    boolean setRead(String userId, String id, boolean read) {
        return jdbc.sql("update notifications set read = :read where id = :id and user_id = :user")
                .param("read", read).param("id", id).param("user", userId)
                .update() == 1;
    }

    int markAllRead(String userId) {
        return jdbc.sql("update notifications set read = true where user_id = :user and not read")
                .param("user", userId).update();
    }

    /** False when the account has no such notification. */
    boolean delete(String userId, String id) {
        return jdbc.sql("delete from notifications where id = :id and user_id = :user")
                .param("id", id).param("user", userId).update() == 1;
    }

    int deleteAll(String userId) {
        return jdbc.sql("delete from notifications where user_id = :user").param("user", userId).update();
    }

    private NotificationView map(ResultSet rs, int row) throws SQLException {
        return new NotificationView(rs.getString("id"), rs.getString("type"),
                json.read(rs.getString("title"), L10n.class), json.read(rs.getString("body"), L10n.class),
                Rows.instant(rs, "created_at"), rs.getBoolean("read"), rs.getString("link"), rs.getString("priority"));
    }
}

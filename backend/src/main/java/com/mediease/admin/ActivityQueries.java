package com.mediease.admin;

import com.mediease.common.db.Rows;
import com.mediease.common.time.ClinicTime;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Reads the activity log. Nothing here, or anywhere, changes it: V18 makes it append-only. */
@Repository
class ActivityQueries {

    static final List<String> LEVELS = List.of("info", "warning", "critical");
    static final List<String> ROLES = List.of("patient", "doctor", "admin", "system");

    private static final String COLUMNS = "id, at, actor_id, actor_name, actor_role, action, target, details, level";

    private final JdbcClient jdbc;

    ActivityQueries(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Filters on the actor's role, the day (India) and the search box; the level is added separately. */
    static Where where(String role, LocalDate day, String q) {
        Where where = new Where().and("actor_role = :role", "role", role);
        if (day != null) {
            where.and("at >= :dayStart", "dayStart", Timestamp.from(day.atStartOfDay(ClinicTime.INDIA).toInstant()))
                    .and("at < :dayEnd", "dayEnd", Timestamp.from(day.plusDays(1).atStartOfDay(ClinicTime.INDIA).toInstant()));
        }
        return where.search("concat_ws(' ', action, target, details, actor_name, actor_role)", q);
    }

    AdminActivityPage page(String level, String role, LocalDate day, String q, int page, int size) {
        Where where = where(role, day, q);
        AdminActivityPage.Levels levels = jdbc.sql("""
                        select count(*) filter (where level = 'info') as info,
                               count(*) filter (where level = 'warning') as warning,
                               count(*) filter (where level = 'critical') as critical
                          from activity_log where\s""" + where.sql())
                .params(where.params())
                .query((rs, n) -> new AdminActivityPage.Levels(rs.getInt("info"), rs.getInt("warning"), rs.getInt("critical")))
                .single();
        where.and("level = :level", "level", level);
        int total = jdbc.sql("select count(*) from activity_log where " + where.sql())
                .params(where.params()).query(Integer.class).single();
        List<AdminActivity> items = list(where, size, Paging.offset(page, size));
        return new AdminActivityPage(items, Paging.page(page), size, total, levels);
    }

    List<AdminActivity> list(Where where, int limit, long offset) {
        return jdbc.sql("select " + COLUMNS + " from activity_log where " + where.sql()
                        + " order by at desc, id desc limit :limit offset :offset")
                .params(where.params())
                .param("limit", limit)
                .param("offset", offset)
                .query((rs, n) -> row(rs))
                .list();
    }

    static AdminActivity row(ResultSet rs) throws SQLException {
        return new AdminActivity(rs.getString("id"), Rows.instant(rs, "at"), rs.getString("actor_id"),
                rs.getString("actor_name"), rs.getString("actor_role"), rs.getString("action"), rs.getString("target"),
                rs.getString("details"), rs.getString("level"));
    }
}

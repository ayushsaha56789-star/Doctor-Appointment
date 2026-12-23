package com.mediease.admin;

import com.mediease.common.api.L10n;
import com.mediease.common.db.DbJson;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The reports page: appointment counts and simulated revenue by day, doctor or specialization. */
@Service
class ReportService {

    static final List<String> GROUPS = List.of("day", "doctor", "spec");
    static final int DEFAULT_DAYS = 30;

    private static final String COUNTS = """
            count(a.id) as total,
            count(a.id) filter (where a.status = 'completed') as completed,
            count(a.id) filter (where a.status in ('cancelled', 'rejected')) as cancelled,
            count(a.id) filter (where a.status = 'no-show') as no_show,
            coalesce(sum(a.total) filter (where a.payment_status = 'paid'), 0) as revenue
            """;

    private final JdbcClient jdbc;
    private final DbJson json;

    ReportService(JdbcClient jdbc, DbJson json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    @Transactional(readOnly = true)
    AdminReport report(String group, LocalDate from, LocalDate to) {
        Filters.range(from, to);
        List<AdminReport.Row> rows = switch (group) {
            case "doctor" -> jdbc.sql("""
                            select d.id as key, d.name as label, %s
                              from appointments a
                              join doctors d on d.id = a.doctor_id
                             where a.date between :from and :to
                             group by d.id, d.name
                             order by total desc, revenue desc, d.name, d.id
                            """.formatted(COUNTS))
                    .param("from", from).param("to", to)
                    .query((rs, n) -> row(rs, L10n.of(rs.getString("label"), rs.getString("label"))))
                    .list();
            case "spec" -> jdbc.sql("""
                            select s.id as key, s.name as label, %s
                              from appointments a
                              join doctors d on d.id = a.doctor_id
                              join specializations s on s.id = d.specialization_id
                             where a.date between :from and :to
                             group by s.id, s.name
                             order by total desc, revenue desc, s.name ->> 'en', s.id
                            """.formatted(COUNTS))
                    .param("from", from).param("to", to)
                    .query((rs, n) -> row(rs, json.read(rs.getString("label"), L10n.class)))
                    .list();
            default -> jdbc.sql("""
                            select cast(g.day as date) as key, %s
                              from generate_series(cast(:from as date), cast(:to as date), interval '1 day') as g(day)
                              left join appointments a on a.date = cast(g.day as date)
                             group by g.day
                             order by g.day
                            """.formatted(COUNTS))
                    .param("from", from).param("to", to)
                    .query((rs, n) -> row(rs, L10n.of(rs.getString("key"), rs.getString("key"))))
                    .list();
        };
        return jdbc.sql("""
                        select %s, coalesce(sum(a.platform_fee) filter (where a.payment_status = 'paid'), 0) as fees
                          from appointments a
                         where a.date between :from and :to
                        """.formatted(COUNTS))
                .param("from", from).param("to", to)
                .query((rs, n) -> new AdminReport(group, from, to, (int) (to.toEpochDay() - from.toEpochDay()) + 1,
                        rows, row(rs, "total", L10n.of("Total", "कुल")), rs.getLong("fees")))
                .single();
    }

    private static AdminReport.Row row(ResultSet rs, L10n label) throws SQLException {
        return row(rs, rs.getString("key"), label);
    }

    private static AdminReport.Row row(ResultSet rs, String key, L10n label) throws SQLException {
        return new AdminReport.Row(key, label, rs.getInt("total"), rs.getInt("completed"), rs.getInt("cancelled"),
                rs.getInt("no_show"), rs.getLong("revenue"));
    }
}

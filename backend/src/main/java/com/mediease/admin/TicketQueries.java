package com.mediease.admin;

import com.mediease.common.db.Rows;
import com.mediease.common.error.ApiException;
import com.mediease.ticket.TicketDesk;
import com.mediease.ticket.TicketView;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

/** Reads support tickets for the admin pages. Status changes go through {@link TicketDesk}. */
@Repository
class TicketQueries {

    static final List<String> CATEGORIES = List.of("booking", "payment", "account", "technical", "feedback", "other");
    static final int PAGE_SIZE = 12;

    private static final String SELECT = """
            select id, reference, name, email, category, subject, message, status, created_at, updated_at
              from support_tickets
            """;

    private final JdbcClient jdbc;

    TicketQueries(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    static Where where(String q, String status, String category) {
        return new Where()
                .and("status = :status", "status", status)
                .and("category = :category", "category", category)
                .search("concat_ws(' ', reference, name, email, subject, message)", q);
    }

    /** Open tickets first, then in progress, then resolved; newest first within each. */
    @Transactional(readOnly = true)
    AdminTicketPage page(Where where, int page, int size) {
        int total = jdbc.sql("select count(*) from support_tickets where " + where.sql())
                .params(where.params()).query(Integer.class).single();
        Map<String, Integer> statuses = new LinkedHashMap<>();
        TicketDesk.STATUSES.forEach(s -> statuses.put(s, 0));
        jdbc.sql("select status, count(*) as n from support_tickets group by status")
                .query((rs, n) -> statuses.put(rs.getString("status"), rs.getInt("n")))
                .list();
        // The text block starts on a new line, so it carries no leading space of its own.
        List<TicketView> items = jdbc.sql(SELECT + " where " + where.sql() + " " + """
                         order by case status when 'open' then 0 when 'in-progress' then 1 else 2 end,
                                  created_at desc, id
                         limit :limit offset :offset""")
                .params(where.params())
                .param("limit", size)
                .param("offset", Paging.offset(page, size))
                .query((rs, n) -> row(rs))
                .list();
        return new AdminTicketPage(items, Paging.page(page), size, total, statuses);
    }

    TicketView get(String id) {
        return jdbc.sql(SELECT + " where id = :id").param("id", id)
                .query((rs, n) -> row(rs))
                .optional()
                .orElseThrow(() -> ApiException.notFound("Ticket not found.", "टिकट नहीं मिला।"));
    }

    private static TicketView row(ResultSet rs) throws SQLException {
        return new TicketView(rs.getString("id"), rs.getString("reference"), rs.getString("name"),
                rs.getString("email"), rs.getString("category"), rs.getString("subject"), rs.getString("message"),
                rs.getString("status"), Rows.instant(rs, "created_at"), Rows.instant(rs, "updated_at"));
    }
}

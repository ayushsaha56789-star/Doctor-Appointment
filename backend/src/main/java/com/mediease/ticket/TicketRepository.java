package com.mediease.ticket;

import com.mediease.common.db.Rows;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Support tickets, in plain SQL. */
@Repository
class TicketRepository {

    /** A ticket and the version it was read at. */
    record TicketRow(TicketView view, String userId, long version) {
    }

    /** The signed-in sender, as the activity log names them. */
    record Sender(String id, String name, String role) {
    }

    private static final String COLUMNS =
            "id, reference, user_id, name, email, category, subject, message, status, created_at, updated_at, version";

    private final JdbcClient jdbc;

    TicketRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    Optional<Sender> sender(String userId) {
        return jdbc.sql("select id, name, role from users where id = :id").param("id", userId)
                .query((rs, n) -> new Sender(rs.getString("id"), rs.getString("name"), rs.getString("role")))
                .optional();
    }

    /** Makes tickets from the same sender wait for each other, so the per-sender limit cannot be raced past. */
    void lockSender(String key) {
        jdbc.sql("select pg_advisory_xact_lock(hashtext(:key))").param("key", "ticket:" + key)
                .query((rs, n) -> 1).list();
    }

    /**
     * When the sender's tickets since {@code since} were made, oldest first: a signed-in sender's
     * by account, and a guest's ({@code userId} null) by email among guest tickets only, so guest
     * tickets written with someone's email cannot use up that person's own limit.
     */
    List<Instant> sentSince(String email, String userId, Instant since) {
        String sender = userId == null ? "user_id is null and email = :email" : "user_id = :user";
        return jdbc.sql("select created_at from support_tickets where " + sender
                        + " and created_at > :since order by created_at")
                .param("email", email).param("user", userId).param("since", Rows.timestamp(since))
                .query((rs, n) -> Rows.instant(rs, "created_at")).list();
    }

    void insert(TicketView t, String userId) {
        jdbc.sql("""
                        insert into support_tickets (id, reference, user_id, name, email, category, subject, message, status,
                                                     created_at, updated_at)
                        values (:id, :reference, :user, :name, :email, :category, :subject, :message, :status, :at, :at)
                        """)
                .param("id", t.id()).param("reference", t.reference()).param("user", userId).param("name", t.name())
                .param("email", t.email()).param("category", t.category()).param("subject", t.subject())
                .param("message", t.message()).param("status", t.status()).param("at", Rows.timestamp(t.createdAt()))
                .update();
    }

    boolean referenceTaken(String reference) {
        return jdbc.sql("select exists (select 1 from support_tickets where reference = :reference)")
                .param("reference", reference).query(Boolean.class).single();
    }

    List<TicketView> forUser(String userId) {
        return jdbc.sql("select " + COLUMNS + " from support_tickets where user_id = :user order by created_at desc, id desc")
                .param("user", userId).query((rs, n) -> row(rs).view()).list();
    }

    Optional<TicketRow> lock(String id) {
        return jdbc.sql("select " + COLUMNS + " from support_tickets where id = :id for update")
                .param("id", id).query((rs, n) -> row(rs)).optional();
    }

    void setStatus(String id, String status, Instant at) {
        jdbc.sql("update support_tickets set status = :status, updated_at = :at, version = version + 1 where id = :id")
                .param("status", status).param("at", Rows.timestamp(at)).param("id", id).update();
    }

    List<String> admins() {
        return jdbc.sql("select id from users where role = 'admin' and status = 'active' order by id")
                .query(String.class).list();
    }

    private static TicketRow row(ResultSet rs) throws SQLException {
        TicketView view = new TicketView(rs.getString("id"), rs.getString("reference"), rs.getString("name"),
                rs.getString("email"), rs.getString("category"), rs.getString("subject"), rs.getString("message"),
                rs.getString("status"), Rows.instant(rs, "created_at"), Rows.instant(rs, "updated_at"));
        return new TicketRow(view, rs.getString("user_id"), rs.getLong("version"));
    }
}

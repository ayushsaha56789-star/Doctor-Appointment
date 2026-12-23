package com.mediease.health;

import com.mediease.common.db.Rows;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** SQL for health reminders ({@code reminders}). */
@Repository
class ReminderRepository {

    private static final String SELECT = """
            select id, patient_id, member_id, type, title, date, time, notes, repeat, done, appointment_id, created_at,
                   version
            from reminders
            """;

    private final JdbcClient jdbc;

    ReminderRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Open reminders first, then by date and time (all-day ones first on their date). */
    List<ReminderView> list(String patientId, boolean onlySelf, String memberId) {
        String filter = onlySelf ? " and member_id is null" : memberId != null ? " and member_id = :member" : "";
        var statement = jdbc.sql(SELECT + "where patient_id = :patient" + filter
                        + " order by done, date, time nulls first, created_at, id")
                .param("patient", patientId);
        if (!onlySelf && memberId != null) {
            statement = statement.param("member", memberId);
        }
        return statement.query(ReminderRepository::row).list();
    }

    Optional<ReminderView> find(String patientId, String id) {
        return jdbc.sql(SELECT + "where id = :id and patient_id = :patient")
                .param("id", id)
                .param("patient", patientId)
                .query(ReminderRepository::row)
                .optional();
    }

    void insert(String id, String patientId, ReminderRequest in, Instant now) {
        jdbc.sql("""
                        insert into reminders (id, patient_id, member_id, type, title, date, time, notes, repeat, done, created_at)
                        values (:id, :patient, :member, :type, :title, :date, :time, :notes, :repeat, false, :now)
                        """)
                .param("id", id)
                .param("patient", patientId)
                .param("member", in.memberId())
                .param("type", in.type())
                .param("title", in.title())
                .param("date", in.date())
                .param("time", HealthTimes.parse(in.time()))
                .param("notes", in.notes())
                .param("repeat", in.repeat())
                .param("now", Rows.timestamp(now))
                .update();
    }

    /** False when the reminder is not the patient's or (with a version) has moved on. */
    boolean update(String patientId, String id, ReminderRequest in) {
        String sql = """
                update reminders set member_id = :member, type = :type, title = :title, date = :date, time = :time,
                       notes = :notes, repeat = :repeat, version = version + 1
                where id = :id and patient_id = :patient""";
        var statement = jdbc.sql(sql + (in.version() == null ? "" : " and version = :version"))
                .param("id", id)
                .param("patient", patientId)
                .param("member", in.memberId())
                .param("type", in.type())
                .param("title", in.title())
                .param("date", in.date())
                .param("time", HealthTimes.parse(in.time()))
                .param("notes", in.notes())
                .param("repeat", in.repeat());
        if (in.version() != null) {
            statement = statement.param("version", in.version());
        }
        return statement.update() == 1;
    }

    void setState(String id, LocalDate date, boolean done) {
        jdbc.sql("update reminders set date = :date, done = :done, version = version + 1 where id = :id")
                .param("id", id)
                .param("date", date)
                .param("done", done)
                .update();
    }

    boolean delete(String patientId, String id) {
        return jdbc.sql("delete from reminders where id = :id and patient_id = :patient")
                .param("id", id)
                .param("patient", patientId)
                .update() == 1;
    }

    private static ReminderView row(ResultSet rs, int n) throws SQLException {
        return new ReminderView(rs.getString("id"), rs.getString("patient_id"), rs.getString("member_id"),
                rs.getString("type"), rs.getString("title"), Rows.date(rs, "date"),
                HealthTimes.format(Rows.time(rs, "time")), rs.getString("notes"), rs.getString("repeat"),
                rs.getBoolean("done"), rs.getString("appointment_id"), Rows.instant(rs, "created_at"),
                rs.getLong("version"));
    }
}

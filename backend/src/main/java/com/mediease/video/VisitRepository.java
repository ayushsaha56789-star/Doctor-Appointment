package com.mediease.video;

import com.mediease.common.db.Rows;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Reads appointments for the video room. It never writes. */
@Repository
class VisitRepository {

    private static final String SELECT = """
            select a.id, a.code, p.user_id as patient_user_id, a.patient_name, d.user_id as doctor_user_id,
                   d.name as doctor_name, a.starts_at, a.ends_at, a.mode, a.status
              from appointments a
              join patients p on p.id = a.patient_id
              join doctors d on d.id = a.doctor_id
            """;

    private final JdbcClient jdbc;

    VisitRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    Optional<Visit> find(String appointmentId) {
        return jdbc.sql(SELECT + " where a.id = :id").param("id", appointmentId).query(VisitRepository::map).optional();
    }

    /** The visits of the rooms in use, in one query; a removed one is simply missing. */
    List<Visit> find(Collection<String> appointmentIds) {
        if (appointmentIds.isEmpty()) {
            return List.of();
        }
        return jdbc.sql(SELECT + " where a.id = any(:ids)")
                .param("ids", appointmentIds.toArray(String[]::new))
                .query(VisitRepository::map).list();
    }

    private static Visit map(ResultSet rs, int row) throws SQLException {
        return new Visit(rs.getString("id"), rs.getString("code"), rs.getString("patient_user_id"),
                rs.getString("patient_name"), rs.getString("doctor_user_id"), rs.getString("doctor_name"),
                Rows.instant(rs, "starts_at"), Rows.instant(rs, "ends_at"), rs.getString("mode"), rs.getString("status"));
    }
}

package com.mediease.admin;

import com.mediease.common.db.Rows;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

/** Reads appointments for the admin pages. Changes go through the appointment service. */
@Repository
class AppointmentQueries {

    static final List<String> STATUSES = List.of("pending", "confirmed", "completed", "cancelled", "rejected", "no-show");
    static final List<String> MODES = List.of("in-person", "video");

    private static final DateTimeFormatter HH_MM = DateTimeFormatter.ofPattern("HH:mm");

    static final String SELECT = """
            select a.id, a.code, a.patient_id, a.member_id, a.patient_name, a.doctor_id, d.name as doctor_name,
                   d.specialization_id, a.hospital_id, h.name as hospital_name, a.date, a.time, a.duration_min, a.mode,
                   a.status, a.reason, a.fee, a.platform_fee, a.discount, a.coupon, a.total, a.payment_status,
                   a.cancel_reason, a.cancelled_by, a.reject_reason, a.created_at
              from appointments a
              join doctors d on d.id = a.doctor_id
              join hospitals h on h.id = a.hospital_id
            """;

    static final String ORDER = " order by a.date desc, a.time desc, a.id";

    private final JdbcClient jdbc;

    AppointmentQueries(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** The list filters. A range that ends before it starts is ignored, as the app does. */
    static Where where(String q, LocalDate from, LocalDate to, String status, String doctorId, String specializationId,
                       String mode) {
        boolean range = from == null || to == null || !to.isBefore(from);
        return new Where()
                .and("a.status = :status", "status", status)
                .and("a.doctor_id = :doctorId", "doctorId", doctorId)
                .and("d.specialization_id = :specializationId", "specializationId", specializationId)
                .and("a.mode = :mode", "mode", mode)
                .and("a.date >= :from", "from", range ? from : null)
                .and("a.date <= :to", "to", range ? to : null)
                .search("concat_ws(' ', a.code, a.patient_name, d.name, a.reason)", q);
    }

    @Transactional(readOnly = true)
    AdminAppointmentPage page(Where where, int page, int size) {
        long[] totals = jdbc.sql("""
                        select count(*) as n, coalesce(sum(a.total), 0) as value
                          from appointments a join doctors d on d.id = a.doctor_id where\s""" + where.sql())
                .params(where.params())
                .query((rs, n) -> new long[] {rs.getLong("n"), rs.getLong("value")})
                .single();
        List<AdminAppointment> items = list(where, size, Paging.offset(page, size));
        Map<String, Integer> statuses = new LinkedHashMap<>();
        STATUSES.forEach(s -> statuses.put(s, 0));
        jdbc.sql("select status, count(*) as n from appointments group by status")
                .query((rs, n) -> statuses.put(rs.getString("status"), rs.getInt("n")))
                .list();
        return new AdminAppointmentPage(items, Paging.page(page), size, (int) totals[0], totals[1], statuses);
    }

    List<AdminAppointment> list(Where where, int limit, long offset) {
        return jdbc.sql(SELECT + " where " + where.sql() + ORDER + " limit :limit offset :offset")
                .params(where.params())
                .param("limit", limit)
                .param("offset", offset)
                .query((rs, n) -> row(rs))
                .list();
    }

    /** Every specialization's English name, by id, for exports. */
    Map<String, String> specializationNames() {
        Map<String, String> names = new LinkedHashMap<>();
        jdbc.sql("select id, name ->> 'en' as name from specializations")
                .query((rs, n) -> names.put(rs.getString("id"), rs.getString("name")))
                .list();
        return names;
    }

    static AdminAppointment row(ResultSet rs) throws SQLException {
        return new AdminAppointment(rs.getString("id"), rs.getString("code"), rs.getString("patient_id"),
                rs.getString("member_id"), rs.getString("patient_name"), rs.getString("doctor_id"),
                rs.getString("doctor_name"), rs.getString("specialization_id"), rs.getString("hospital_id"),
                rs.getString("hospital_name"), Rows.date(rs, "date"), Rows.time(rs, "time").format(HH_MM),
                rs.getInt("duration_min"), rs.getString("mode"), rs.getString("status"), rs.getString("reason"),
                rs.getInt("fee"), rs.getInt("platform_fee"), rs.getInt("discount"), rs.getString("coupon"),
                rs.getInt("total"), rs.getString("payment_status"), rs.getString("cancel_reason"),
                rs.getString("cancelled_by"), rs.getString("reject_reason"), Rows.instant(rs, "created_at"));
    }
}

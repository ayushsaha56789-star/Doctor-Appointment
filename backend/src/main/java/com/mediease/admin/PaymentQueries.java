package com.mediease.admin;

import com.mediease.common.db.Rows;
import com.mediease.common.time.ClinicTime;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

/**
 * Reads the simulated payments for the admin pages. Refunds happen when an appointment is
 * cancelled, through the appointment service; nothing here changes a payment.
 */
@Repository
class PaymentQueries {

    static final List<String> STATUSES = List.of("success", "failed", "pending", "refunded");
    static final List<String> METHODS = List.of("upi", "card", "netbanking", "wallet", "pay-later");
    static final int PAGE_SIZE = 12;

    private static final String FROM = """
              from payments p
              join appointments a on a.id = p.appointment_id
              join doctors d on d.id = p.doctor_id
            """;

    private static final String SELECT = """
            select p.id, p.txn_ref, p.appointment_id, a.code, p.patient_id, a.patient_name, p.doctor_id,
                   d.name as doctor_name, p.fee, p.platform_fee, p.discount, p.coupon, p.amount, p.method,
                   p.method_label, p.status, p.created_at, p.refunded_at, p.refund_amount, p.simulated
            """ + FROM;

    private final JdbcClient jdbc;

    PaymentQueries(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** The filters; dates are India days of when the payment was made. A to before from is ignored. */
    static Where where(String q, LocalDate from, LocalDate to, String status, String method) {
        boolean range = from == null || to == null || !to.isBefore(from);
        return new Where()
                .and("p.status = :status", "status", status)
                .and("p.method = :method", "method", method)
                .and("p.created_at >= :from", "from", range && from != null ? start(from) : null)
                .and("p.created_at < :to", "to", range && to != null ? start(to.plusDays(1)) : null)
                .search("concat_ws(' ', p.txn_ref, a.code, a.patient_name, d.name, p.coupon)", q);
    }

    private static Timestamp start(LocalDate day) {
        return Timestamp.from(day.atStartOfDay(ClinicTime.INDIA).toInstant());
    }

    @Transactional(readOnly = true)
    AdminPaymentPage page(Where where, int page, int size) {
        record Sums(int count, AdminPaymentPage.Totals totals) {
        }
        Sums sums = jdbc.sql("""
                        select count(*) as n,
                               coalesce(sum(p.amount) filter (where p.status = 'success'), 0)
                                 + coalesce(sum(p.amount - coalesce(p.refund_amount, p.amount))
                                            filter (where p.status = 'refunded'), 0) as collected,
                               coalesce(sum(coalesce(p.refund_amount, p.amount)) filter (where p.status = 'refunded'), 0)
                                 as refunded,
                               coalesce(sum(p.platform_fee) filter (where p.status = 'success'), 0) as fees
                        """ + FROM + " where " + where.sql())
                .params(where.params())
                .query((rs, n) -> new Sums(rs.getInt("n"), new AdminPaymentPage.Totals(rs.getLong("collected"),
                        rs.getLong("refunded"), rs.getLong("fees"))))
                .single();
        Map<String, Integer> statuses = new LinkedHashMap<>();
        STATUSES.forEach(s -> statuses.put(s, 0));
        jdbc.sql("select status, count(*) as n from payments group by status")
                .query((rs, n) -> statuses.put(rs.getString("status"), rs.getInt("n")))
                .list();
        return new AdminPaymentPage(list(where, size, Paging.offset(page, size)), Paging.page(page), size, sums.count(),
                sums.totals(), statuses);
    }

    List<AdminPayment> list(Where where, int limit, long offset) {
        return jdbc.sql(SELECT + " where " + where.sql()
                        + " order by p.created_at desc, p.id limit :limit offset :offset")
                .params(where.params())
                .param("limit", limit)
                .param("offset", offset)
                .query((rs, n) -> row(rs))
                .list();
    }

    private static AdminPayment row(ResultSet rs) throws SQLException {
        int refund = rs.getInt("refund_amount");
        Integer refundAmount = rs.wasNull() ? null : refund;
        return new AdminPayment(rs.getString("id"), rs.getString("txn_ref"), rs.getString("appointment_id"),
                rs.getString("code"), rs.getString("patient_id"), rs.getString("patient_name"),
                rs.getString("doctor_id"), rs.getString("doctor_name"), rs.getInt("fee"), rs.getInt("platform_fee"),
                rs.getInt("discount"), rs.getString("coupon"), rs.getInt("amount"), rs.getString("method"),
                rs.getString("method_label"), rs.getString("status"), Rows.instant(rs, "created_at"),
                Rows.instant(rs, "refunded_at"), refundAmount, rs.getBoolean("simulated"));
    }
}

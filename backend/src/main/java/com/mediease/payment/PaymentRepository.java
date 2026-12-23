package com.mediease.payment;

import com.mediease.common.db.Rows;
import com.mediease.payment.PaymentPage.DueAtClinic;
import com.mediease.payment.PaymentPage.Summary;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Reads a patient's (simulated) payments. */
@Repository
class PaymentRepository {

    private static final DateTimeFormatter HH_MM = DateTimeFormatter.ofPattern("HH:mm");

    /** How a list may be sorted. The SQL is fixed here, never taken from a request. */
    enum Sort {
        NEWEST("x.created_at desc, x.id"), OLDEST("x.created_at, x.id"), AMOUNT("x.amount desc, x.created_at desc, x.id");

        private final String order;

        Sort(String order) {
            this.order = order;
        }

        static Sort of(String value) {
            return valueOf(value.toUpperCase(Locale.ROOT));
        }
    }

    /** List filters; the ones that are null are not applied. */
    record Filter(String method, String status, String query, Sort sort, int page, int size) {
    }

    private static final String FROM = """
              from payments x
              join appointments a on a.id = x.appointment_id
              join doctors d on d.id = x.doctor_id
            """;

    private static final String COLUMNS = """
            select x.id, x.appointment_id, a.code as appointment_code, x.patient_id, a.patient_name, x.doctor_id,
                   d.name as doctor_name, x.fee, x.platform_fee, x.discount, x.coupon, x.amount, x.method,
                   x.method_label, x.status, x.txn_ref, x.created_at, x.refund_amount, x.refunded_at, x.simulated
            """;

    private final JdbcClient jdbc;

    PaymentRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    List<PaymentView> page(String patientId, Filter filter) {
        Map<String, Object> params = new HashMap<>();
        String where = where(patientId, filter, params);
        return jdbc.sql(COLUMNS + FROM + where + " order by " + filter.sort().order + " limit :limit offset :offset")
                .params(params)
                .param("limit", filter.size())
                .param("offset", (long) filter.page() * filter.size())
                .query((rs, n) -> view(rs))
                .list();
    }

    int count(String patientId, Filter filter) {
        Map<String, Object> params = new HashMap<>();
        String where = where(patientId, filter, params);
        return jdbc.sql("select count(*)" + FROM + where).params(params).query(Integer.class).single();
    }

    /** The patient's payment, or empty when there is none with this id for them. */
    Optional<PaymentView> find(String patientId, String id) {
        return jdbc.sql(COLUMNS + FROM + " where x.id = :id and x.patient_id = :patient")
                .param("id", id)
                .param("patient", patientId)
                .query((rs, n) -> view(rs))
                .optional();
    }

    Summary summary(String patientId) {
        return jdbc.sql("""
                        select coalesce(sum(amount) filter (where status in ('success', 'refunded')), 0) as paid,
                               coalesce(sum(refund_amount), 0) as refunded, count(*) as count
                          from payments where patient_id = :patient
                        """)
                .param("patient", patientId)
                .query((rs, n) -> {
                    int paid = rs.getInt("paid");
                    int refunded = rs.getInt("refunded");
                    return new Summary(paid, refunded, paid - refunded, rs.getInt("count"));
                })
                .single();
    }

    /** Upcoming visits to be paid at the clinic, soonest first. */
    List<DueAtClinic> dueAtClinic(String patientId, Instant now, int limit) {
        return jdbc.sql("""
                        select a.id, a.code, d.name as doctor_name, a.patient_name, a.date, a.time, a.mode, a.total
                          from appointments a
                          join doctors d on d.id = a.doctor_id
                         where a.patient_id = :patient and a.payment_status = 'pay-later'
                           and a.status in ('pending', 'confirmed') and a.ends_at > :now
                         order by a.starts_at, a.id
                         limit :limit
                        """)
                .param("patient", patientId)
                .param("now", Rows.timestamp(now))
                .param("limit", limit)
                .query((rs, n) -> new DueAtClinic(rs.getString("id"), rs.getString("code"), rs.getString("doctor_name"),
                        rs.getString("patient_name"), Rows.date(rs, "date"), Rows.time(rs, "time").format(HH_MM),
                        rs.getString("mode"), rs.getInt("total")))
                .list();
    }

    /** The where clause for the filters; the text is fixed here and values go in {@code params}. */
    private static String where(String patientId, Filter filter, Map<String, Object> params) {
        StringBuilder where = new StringBuilder(" where x.patient_id = :patient");
        params.put("patient", patientId);
        if (filter.method() != null) {
            where.append(" and x.method = :method");
            params.put("method", filter.method());
        }
        if (filter.status() != null) {
            where.append(" and x.status = :status");
            params.put("status", filter.status());
        }
        if (filter.query() != null) {
            // Doctor, booking code, reference or method, as the app's search box matches them.
            where.append(" and strpos(lower(concat_ws(' ', d.name, a.code, x.txn_ref, x.method_label)), :query) > 0");
            params.put("query", filter.query().toLowerCase(Locale.ROOT));
        }
        return where.toString();
    }

    private static PaymentView view(ResultSet rs) throws SQLException {
        return new PaymentView(rs.getString("id"), rs.getString("appointment_id"), rs.getString("appointment_code"),
                rs.getString("patient_id"), rs.getString("patient_name"), rs.getString("doctor_id"),
                rs.getString("doctor_name"), rs.getInt("fee"), rs.getInt("platform_fee"), rs.getInt("discount"),
                rs.getString("coupon"), rs.getInt("amount"), rs.getString("method"), rs.getString("method_label"),
                rs.getString("status"), rs.getString("txn_ref"), Rows.instant(rs, "created_at"),
                rs.getObject("refund_amount", Integer.class), Rows.instant(rs, "refunded_at"),
                rs.getBoolean("simulated"));
    }
}

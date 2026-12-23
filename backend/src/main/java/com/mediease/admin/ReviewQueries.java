package com.mediease.admin;

import com.mediease.common.db.DbJson;
import com.mediease.common.db.Rows;
import com.mediease.common.error.ApiException;
import com.mediease.review.ReviewModeration;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

/** Reads reviews for moderation. Changes go through {@link ReviewModeration}, which keeps ratings right. */
@Repository
class ReviewQueries {

    static final int PAGE_SIZE = 12;

    private static final String SELECT = """
            select r.id, r.doctor_id, d.name as doctor_name, r.patient_id, r.patient_name, r.appointment_id, r.rating,
                   r.title, r.comment, r.tags, r.date, r.status, r.helpful_count, r.verified, r.reply_text, r.reply_date
              from reviews r
              join doctors d on d.id = r.doctor_id
            """;

    private final JdbcClient jdbc;

    ReviewQueries(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    static Where where(String q, String status, String doctorId, Integer rating) {
        return new Where()
                .and("r.status = :status", "status", status)
                .and("r.doctor_id = :doctor", "doctor", doctorId)
                .and("r.rating = :rating", "rating", rating)
                .search("concat_ws(' ', r.patient_name, r.title, r.comment, d.name)", q);
    }

    @Transactional(readOnly = true)
    AdminReviewPage page(Where where, int page, int size) {
        int total = jdbc.sql("select count(*) from reviews r join doctors d on d.id = r.doctor_id where " + where.sql())
                .params(where.params()).query(Integer.class).single();
        Map<String, Integer> statuses = new LinkedHashMap<>();
        ReviewModeration.STATUSES.forEach(s -> statuses.put(s, 0));
        jdbc.sql("select status, count(*) as n from reviews group by status")
                .query((rs, n) -> statuses.put(rs.getString("status"), rs.getInt("n")))
                .list();
        List<AdminReview> items = jdbc.sql(SELECT + " where " + where.sql()
                        + " order by r.date desc, r.id desc limit :limit offset :offset")
                .params(where.params())
                .param("limit", size)
                .param("offset", Paging.offset(page, size))
                .query((rs, n) -> row(rs))
                .list();
        return new AdminReviewPage(items, Paging.page(page), size, total, statuses);
    }

    AdminReview get(String id) {
        return jdbc.sql(SELECT + " where r.id = :id").param("id", id)
                .query((rs, n) -> row(rs))
                .optional()
                .orElseThrow(() -> ApiException.notFound("Review not found.", "समीक्षा नहीं मिली।"));
    }

    private static AdminReview row(ResultSet rs) throws SQLException {
        return new AdminReview(rs.getString("id"), rs.getString("doctor_id"), rs.getString("doctor_name"),
                rs.getString("patient_id"), rs.getString("patient_name"), rs.getString("appointment_id"),
                rs.getInt("rating"), rs.getString("title"), rs.getString("comment"), DbJson.strings(rs, "tags"),
                Rows.date(rs, "date"), rs.getString("status"), rs.getInt("helpful_count"), rs.getBoolean("verified"),
                rs.getString("reply_text"), Rows.date(rs, "reply_date"));
    }
}

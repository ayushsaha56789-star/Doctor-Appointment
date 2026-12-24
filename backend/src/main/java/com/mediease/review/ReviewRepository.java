package com.mediease.review;

import com.mediease.common.api.L10n;
import com.mediease.common.db.DbJson;
import com.mediease.common.db.Rows;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Reviews, helpful votes and the doctor's rating, in plain SQL. */
@Repository
class ReviewRepository {

    /** A doctor's headline rating ({@code doctors.rating} and {@code review_count}). */
    record DoctorTotals(String id, String userId, String name, double rating, int reviewCount) {
    }

    /** A visit the patient wants to review. */
    record VisitToReview(String id, String doctorId, LocalDate date, String status) {
    }

    private static final String REVIEW_COLUMNS = """
            r.id, r.doctor_id, r.patient_id, r.patient_name, r.appointment_id, r.rating, r.title, r.comment, r.tags,
            r.date, r.status, r.helpful_count, r.verified, r.reply_text, r.reply_date, r.version
            """;

    private static final String DOCTOR_COLUMNS = "d.name as doctor_name, d.gender, d.portrait, s.specialist";

    private final JdbcClient jdbc;
    private final DbJson json;

    ReviewRepository(JdbcClient jdbc, DbJson json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    // ---- Doctors --------------------------------------------------------------------------------

    Optional<DoctorTotals> doctor(String doctorId, boolean activeOnly) {
        return jdbc.sql("select id, user_id, name, rating, review_count from doctors where id = :id"
                        + (activeOnly ? " and status = 'active'" : ""))
                .param("id", doctorId)
                .query((rs, n) -> new DoctorTotals(rs.getString("id"), rs.getString("user_id"), rs.getString("name"),
                        rs.getBigDecimal("rating").doubleValue(), rs.getInt("review_count")))
                .optional();
    }

    /**
     * Moves the doctor's rating by a review added, removed or changed, the way the app's
     * {@code adjust} does: the count changes by {@code countDelta} (never below 0), and the rating
     * becomes {@code (rating × old count + ratingDelta) / new count}, to one decimal and between 1
     * and 5, or 0 when no reviews are left. Only published reviews count.
     */
    void adjustRating(String doctorId, int ratingDelta, int countDelta) {
        jdbc.sql("""
                        update doctors
                           set review_count = greatest(0, review_count + :dc),
                               rating = case when review_count + :dc <= 0 then 0
                                             else least(5, greatest(1, round((rating * review_count + :dr)
                                                                              / (review_count + :dc), 1))) end
                         where id = :id
                        """)
                .param("dc", countDelta).param("dr", ratingDelta).param("id", doctorId).update();
    }

    Optional<String> patientUser(String patientId) {
        return jdbc.sql("select user_id from patients where id = :id").param("id", patientId)
                .query(String.class).optional();
    }

    /** Active admin accounts, for moderation and support notifications. */
    List<String> admins() {
        return jdbc.sql("select id from users where role = 'admin' and status = 'active' order by id")
                .query(String.class).list();
    }

    // ---- Public and doctor lists ------------------------------------------------------------------

    List<ReviewRow> published(String doctorId, String sort, int size, int offset) {
        String order = switch (sort) {
            case "highest" -> "r.rating desc, r.date desc, r.id desc";
            case "lowest" -> "r.rating asc, r.date desc, r.id desc";
            default -> "r.date desc, r.id desc";
        };
        return jdbc.sql("select " + REVIEW_COLUMNS + " from reviews r where r.doctor_id = :doctor and r.status = 'published'"
                        + " order by " + order + " limit :size offset :offset")
                .param("doctor", doctorId).param("size", size).param("offset", offset)
                .query(this::review).list();
    }

    /**
     * Reviews per star, "5" to "1", every star present. {@code visibleToDoctor} counts every review
     * but hidden ones; otherwise only published ones.
     */
    Map<String, Integer> distribution(String doctorId, boolean visibleToDoctor) {
        Map<String, Integer> out = new LinkedHashMap<>();
        for (int star = 5; star >= 1; star--) {
            out.put(String.valueOf(star), 0);
        }
        jdbc.sql("select rating, count(*) as n from reviews where doctor_id = :doctor and "
                        + (visibleToDoctor ? "status <> 'hidden'" : "status = 'published'") + " group by rating")
                .param("doctor", doctorId)
                .query((rs, n) -> Map.entry(String.valueOf(rs.getInt("rating")), rs.getInt("n")))
                .list()
                .forEach(e -> out.put(e.getKey(), e.getValue()));
        return out;
    }

    /** The doctor's reviews but hidden ones; {@code rating} limits them to one star value, {@code unanswered} to those without a reply. */
    List<ReviewRow> forDoctor(String doctorId, Integer rating, boolean unanswered, int size, int offset) {
        return jdbc.sql("select " + REVIEW_COLUMNS + " from reviews r where " + doctorFilter(rating, unanswered)
                        + " order by r.date desc, r.id desc limit :size offset :offset")
                .param("doctor", doctorId).param("rating", rating).param("size", size).param("offset", offset)
                .query(this::review).list();
    }

    int countForDoctor(String doctorId, Integer rating, boolean unanswered) {
        return jdbc.sql("select count(*) from reviews r where " + doctorFilter(rating, unanswered))
                .param("doctor", doctorId).param("rating", rating)
                .query(Integer.class).single();
    }

    private static String doctorFilter(Integer rating, boolean unanswered) {
        return "r.doctor_id = :doctor and r.status <> 'hidden'"
                + (rating == null ? "" : " and r.rating = :rating")
                + (unanswered ? " and r.reply_text is null" : "");
    }

    // ---- The patient's reviews --------------------------------------------------------------------

    /** The patient's reviews, newest first, or just one when {@code reviewId} is given. */
    List<PatientReview> forPatient(String patientId, String reviewId) {
        return jdbc.sql("select " + REVIEW_COLUMNS + ", " + DOCTOR_COLUMNS + """
                        , a.code, a.date as visit_date, a.time, a.mode, a.patient_name as visit_patient, a.member_id
                          from reviews r
                          join doctors d on d.id = r.doctor_id
                          join specializations s on s.id = d.specialization_id
                          left join appointments a on a.id = r.appointment_id
                         where r.patient_id = :patient
                        """ + (reviewId == null ? "" : " and r.id = :review") + " order by r.date desc, r.id desc")
                .param("patient", patientId).param("review", reviewId)
                .query((rs, n) -> {
                    ReviewRow r = review(rs, n);
                    ReviewVisit visit = r.appointmentId() == null ? null : new ReviewVisit(r.appointmentId(),
                            rs.getString("code"), Rows.date(rs, "visit_date"), Rows.time(rs, "time"), rs.getString("mode"),
                            rs.getString("visit_patient"), rs.getString("member_id") != null);
                    return new PatientReview(r.id(), reviewDoctor(rs), r.rating(), r.title(), r.comment(), r.tags(), r.date(),
                            r.status(), r.helpfulCount(), r.verified(), r.reply(), visit, r.version());
                })
                .list();
    }

    /** Completed visits without a review, on or after {@code from}, most recent first. */
    List<AwaitingReview> awaiting(String patientId, LocalDate from, LocalDate today) {
        return jdbc.sql("select a.id, a.code, a.date, a.time, a.mode, a.patient_name, a.member_id, a.doctor_id, " + DOCTOR_COLUMNS + """
                          from appointments a
                          join doctors d on d.id = a.doctor_id
                          join specializations s on s.id = d.specialization_id
                         where a.patient_id = :patient and a.status = 'completed' and a.date >= :from
                           and not exists (select 1 from reviews r where r.appointment_id = a.id)
                         order by a.date desc, a.time desc, a.id
                        """)
                .param("patient", patientId).param("from", from)
                .query((rs, n) -> {
                    LocalDate date = Rows.date(rs, "date");
                    ReviewVisit visit = new ReviewVisit(rs.getString("id"), rs.getString("code"), date, Rows.time(rs, "time"),
                            rs.getString("mode"), rs.getString("patient_name"), rs.getString("member_id") != null);
                    int daysLeft = (int) Math.max(0, ReviewRules.WINDOW_DAYS - (today.toEpochDay() - date.toEpochDay()));
                    return new AwaitingReview(visit, reviewDoctor(rs), daysLeft);
                })
                .list();
    }

    /** Completed visits without a review from before {@code from}: too late to review. */
    int expired(String patientId, LocalDate from) {
        return jdbc.sql("""
                        select count(*) from appointments a
                         where a.patient_id = :patient and a.status = 'completed' and a.date < :from
                           and not exists (select 1 from reviews r where r.appointment_id = a.id)
                        """)
                .param("patient", patientId).param("from", from)
                .query(Integer.class).single();
    }

    Optional<VisitToReview> visit(String patientId, String appointmentId) {
        return jdbc.sql("select id, doctor_id, date, status from appointments where id = :id and patient_id = :patient")
                .param("id", appointmentId).param("patient", patientId)
                .query((rs, n) -> new VisitToReview(rs.getString("id"), rs.getString("doctor_id"), Rows.date(rs, "date"),
                        rs.getString("status")))
                .optional();
    }

    boolean reviewed(String appointmentId) {
        return jdbc.sql("select exists (select 1 from reviews where appointment_id = :id)")
                .param("id", appointmentId).query(Boolean.class).single();
    }

    // ---- Writes -----------------------------------------------------------------------------------

    void insert(ReviewRow r) {
        jdbc.sql("""
                        insert into reviews (id, doctor_id, patient_id, patient_name, appointment_id, rating, title, comment,
                                             tags, date, status, helpful_count, verified)
                        values (:id, :doctor, :patient, :name, :appointment, :rating, :title, :comment,
                        """ + DbJson.textArray("tags") + ", :date, :status, 0, :verified)")
                .param("id", r.id()).param("doctor", r.doctorId()).param("patient", r.patientId())
                .param("name", r.patientName()).param("appointment", r.appointmentId()).param("rating", r.rating())
                .param("title", r.title()).param("comment", r.comment()).param("tags", json.write(r.tags()))
                .param("date", r.date()).param("status", r.status()).param("verified", r.verified())
                .update();
    }

    Optional<ReviewRow> find(String id) {
        return jdbc.sql("select " + REVIEW_COLUMNS + " from reviews r where r.id = :id")
                .param("id", id).query(this::review).optional();
    }

    /** The review, locked until the transaction ends, so changes to it and its doctor's rating happen in turn. */
    Optional<ReviewRow> lock(String id) {
        return jdbc.sql("select " + REVIEW_COLUMNS + " from reviews r where r.id = :id for update")
                .param("id", id).query(this::review).optional();
    }

    /** Replaces what the patient wrote; false when the review changed since {@code version}. */
    boolean update(String id, int rating, String title, String comment, List<String> tags, String status, long version) {
        return jdbc.sql("update reviews set rating = :rating, title = :title, comment = :comment, tags = "
                        + DbJson.textArray("tags") + ", status = :status, version = version + 1"
                        + " where id = :id and version = :version")
                .param("rating", rating).param("title", title).param("comment", comment).param("tags", json.write(tags))
                .param("status", status).param("id", id).param("version", version)
                .update() == 1;
    }

    void setStatus(String id, String status) {
        jdbc.sql("update reviews set status = :status, version = version + 1 where id = :id")
                .param("status", status).param("id", id).update();
    }

    void reply(String id, String text, LocalDate date) {
        jdbc.sql("update reviews set reply_text = :text, reply_date = :date, version = version + 1 where id = :id")
                .param("text", text).param("date", date).param("id", id).update();
    }

    void delete(String id) {
        jdbc.sql("delete from reviews where id = :id").param("id", id).update();
    }

    // ---- Helpful votes ----------------------------------------------------------------------------

    /** Adds the account's vote; false when it had already voted. */
    boolean addVote(String reviewId, String userId, Instant at) {
        return jdbc.sql("""
                        insert into review_votes (review_id, user_id, created_at) values (:review, :user, :at)
                        on conflict do nothing
                        """)
                .param("review", reviewId).param("user", userId).param("at", Rows.timestamp(at))
                .update() == 1;
    }

    /**
     * Counts one more helpful vote and returns the new count. The version stays as it is: a vote
     * is not an edit, so it must not make the patient's next edit fail.
     */
    int countVote(String reviewId) {
        return jdbc.sql("update reviews set helpful_count = helpful_count + 1 where id = :id returning helpful_count")
                .param("id", reviewId).query(Integer.class).single();
    }

    List<String> votedReviews(String userId, String doctorId) {
        return jdbc.sql("""
                        select v.review_id from review_votes v join reviews r on r.id = v.review_id
                         where v.user_id = :user and r.doctor_id = :doctor and r.status = 'published'
                         order by v.created_at, v.review_id
                        """)
                .param("user", userId).param("doctor", doctorId).query(String.class).list();
    }

    /** The doctor's published reviews written by this account. */
    List<String> ownReviews(String userId, String doctorId) {
        return jdbc.sql("""
                        select r.id from reviews r join patients p on p.id = r.patient_id
                         where p.user_id = :user and r.doctor_id = :doctor and r.status = 'published'
                         order by r.date, r.id
                        """)
                .param("user", userId).param("doctor", doctorId).query(String.class).list();
    }

    // ---- Mapping ----------------------------------------------------------------------------------

    private ReviewRow review(ResultSet rs, int n) throws SQLException {
        return new ReviewRow(rs.getString("id"), rs.getString("doctor_id"), rs.getString("patient_id"),
                rs.getString("patient_name"), rs.getString("appointment_id"), rs.getInt("rating"), rs.getString("title"),
                rs.getString("comment"), DbJson.strings(rs, "tags"), Rows.date(rs, "date"), rs.getString("status"),
                rs.getInt("helpful_count"), rs.getBoolean("verified"), rs.getString("reply_text"),
                Rows.date(rs, "reply_date"), rs.getLong("version"));
    }

    @SuppressWarnings("unchecked")
    private ReviewDoctor reviewDoctor(ResultSet rs) throws SQLException {
        return new ReviewDoctor(rs.getString("doctor_id"), rs.getString("doctor_name"), rs.getString("gender"),
                json.read(rs.getString("portrait"), Map.class), json.read(rs.getString("specialist"), L10n.class));
    }
}

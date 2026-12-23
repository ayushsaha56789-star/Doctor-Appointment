package com.mediease.appointment;

import com.mediease.appointment.AppointmentView.Event;
import com.mediease.common.db.DbJson;
import com.mediease.common.db.Rows;
import com.mediease.policy.Policies;
import com.mediease.policy.Policies.Price;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Reads and writes appointments and their timelines. */
@Repository
class AppointmentRepository {

    private static final DateTimeFormatter HH_MM = DateTimeFormatter.ofPattern("HH:mm");

    /** Whose appointments a query may see. The column names are fixed here, never taken from a request. */
    enum Owner {
        PATIENT("a.patient_id"), DOCTOR("a.doctor_id");

        private final String column;

        Owner(String column) {
            this.column = column;
        }
    }

    /**
     * A doctor as booking needs them. {@code acceptingNewPatients} false: only people the doctor
     * has seen before may book (see {@link #hasSeen}).
     */
    record BookingDoctor(String id, String userId, String name, String hospitalId, int fee, Integer videoFee,
                         List<String> modes, boolean instantBooking, boolean active, boolean acceptingNewPatients) {

        /** The fee for a mode: the video fee for video visits when the doctor has one. */
        int feeFor(String mode) {
            return "video".equals(mode) && videoFee != null ? videoFee : fee;
        }
    }

    /** What a new booking stores. */
    record NewAppointment(String id, String code, String patientId, String memberId, String patientName,
                          String doctorId, String hospitalId, LocalDate date, LocalTime time, int durationMin,
                          Instant startsAt, Instant endsAt, String mode, String status, String reason,
                          List<String> symptoms, String notes, List<String> sharedRecordIds, Price price,
                          String paymentStatus, String followUpOf, int reminderMinutesBefore, String bookingKey,
                          String bookingRequestHash, Instant createdAt) {
    }

    /** A booking made with an Idempotency-Key; {@code requestHash} is null for ones made before V15. */
    record KeyedBooking(String id, String requestHash) {
    }

    /** List filters; {@code scope} is upcoming, past or all, and the others are optional. */
    record ListFilter(String scope, String status, LocalDate date, int page, int size) {
    }

    private static final String LOCK_COLUMNS = """
            select a.id, a.code, a.patient_id, p.user_id as patient_user_id, a.member_id, a.patient_name, a.doctor_id,
                   d.user_id as doctor_user_id, d.name as doctor_name, a.date, a.time, a.starts_at, a.ends_at, a.mode,
                   a.status, a.fee, a.platform_fee, a.discount, a.coupon, a.total, a.payment_status, a.reschedule_count,
                   h.name as hospital_name, a.reminder_minutes_before, a.created_at
              from appointments a
              join patients p on p.id = a.patient_id
              join doctors d on d.id = a.doctor_id
              join hospitals h on h.id = a.hospital_id
            """;

    private static final String VIEW_COLUMNS = """
            select a.id, a.code, a.patient_id, a.member_id, a.patient_name, a.doctor_id, d.name as doctor_name,
                   a.hospital_id, h.name as hospital_name, a.date, a.time, a.duration_min, a.starts_at, a.ends_at, a.mode,
                   a.status, a.reason, a.symptoms, a.notes, a.shared_record_ids, a.fee, a.platform_fee, a.discount,
                   a.coupon, a.total, a.payment_status, a.reschedule_count, a.cancel_reason, a.cancelled_by,
                   a.reject_reason, a.follow_up_of, a.follow_up_date, a.reminder_minutes_before, a.created_at,
                   a.updated_at,
                   (select x.id from payments x where x.appointment_id = a.id and x.status <> 'failed') as payment_id,
                   (select x.id from prescriptions x where x.appointment_id = a.id) as prescription_id,
                   (select x.id from consultation_notes x where x.appointment_id = a.id) as consultation_note_id,
                   (select x.id from reviews x where x.appointment_id = a.id) as review_id
              from appointments a
              join doctors d on d.id = a.doctor_id
              join hospitals h on h.id = a.hospital_id
            """;

    /** When the visit reminder is due. */
    private static final String REMIND_AT = "(a.starts_at - make_interval(mins => a.reminder_minutes_before))";

    /** Pending or confirmed and not yet over: what the app lists as upcoming. */
    private static final String UPCOMING = "(a.status in ('pending', 'confirmed') and a.ends_at > :now)";

    private final JdbcClient jdbc;
    private final DbJson json;

    AppointmentRepository(JdbcClient jdbc, DbJson json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    Optional<BookingDoctor> doctor(String doctorId) {
        return jdbc.sql("""
                        select id, user_id, name, hospital_id, fee, video_fee, modes, instant_booking, status,
                               accepting_new_patients
                          from doctors where id = :id
                        """)
                .param("id", doctorId)
                .query((rs, n) -> new BookingDoctor(rs.getString("id"), rs.getString("user_id"), rs.getString("name"),
                        rs.getString("hospital_id"), rs.getInt("fee"), rs.getObject("video_fee", Integer.class),
                        DbJson.strings(rs, "modes"), rs.getBoolean("instant_booking"),
                        "active".equals(rs.getString("status")), rs.getBoolean("accepting_new_patients")))
                .optional();
    }

    /**
     * Whether the doctor has seen this person before: the account holder when {@code memberId} is
     * null, else that family member. Any earlier booking counts except a declined one, the same
     * bookings that put someone on the doctor's patient list.
     */
    boolean hasSeen(String doctorId, String patientId, String memberId) {
        return jdbc.sql("""
                        select exists (select 1 from appointments
                                        where doctor_id = :doctor and patient_id = :patient
                                          and member_id is not distinct from :member and status <> 'rejected')
                        """)
                .param("doctor", doctorId)
                .param("patient", patientId)
                .param("member", memberId)
                .query(Boolean.class)
                .single();
    }

    /** The appointment, locked until the transaction ends, if the owner may see it. */
    Optional<Appointment> lock(String id, Owner owner, String ownerId) {
        return jdbc.sql(LOCK_COLUMNS + " where a.id = :id and " + owner.column + " = :owner for update of a")
                .param("id", id)
                .param("owner", ownerId)
                .query((rs, n) -> appointment(rs))
                .optional();
    }

    /** The appointment, locked until the transaction ends, whoever owns it: for the timers. */
    Optional<Appointment> lockById(String id) {
        return jdbc.sql(LOCK_COLUMNS + " where a.id = :id for update of a")
                .param("id", id)
                .query((rs, n) -> appointment(rs))
                .optional();
    }

    /**
     * Requests the doctor has not answered within {@value Policies#REQUEST_RESPONSE_HOURS} hours, or
     * whose time has come. Oldest first; {@code doctorIds} null means every doctor.
     */
    List<String> unansweredRequests(Instant now, Collection<String> doctorIds, int limit) {
        return due("a.status = 'pending' and (a.created_at <= :answerBy or a.starts_at <= :now)", "a.created_at",
                now, doctorIds, limit,
                Map.of("answerBy", Rows.timestamp(now.minus(Duration.ofHours(Policies.REQUEST_RESPONSE_HOURS)))));
    }

    /** Confirmed visits that ended {@value Policies#MISSED_AFTER_HOURS} hours ago or more and were never completed. */
    List<String> unclosedVisits(Instant now, Collection<String> doctorIds, int limit) {
        return due("a.status = 'confirmed' and a.ends_at <= :closeBy", "a.ends_at", now, doctorIds, limit,
                Map.of("closeBy", Rows.timestamp(now.minus(Duration.ofHours(Policies.MISSED_AFTER_HOURS)))));
    }

    /**
     * Confirmed visits whose reminder time has come, soonest first. A visit booked or moved after its
     * reminder time gets none (the patient has just seen it), and each reminder time sends one.
     */
    List<String> dueReminders(Instant now, Collection<String> doctorIds, int limit) {
        return due("a.status = 'confirmed' and a.reminder_minutes_before is not null and a.starts_at > :now"
                        + " and " + REMIND_AT + " <= :now and a.created_at < " + REMIND_AT
                        + " and not exists (select 1 from appointment_events e where e.appointment_id = a.id"
                        + " and e.type in ('reminder', 'rescheduled') and e.at >= " + REMIND_AT + ")",
                "a.starts_at", now, doctorIds, limit, Map.of());
    }

    /** Whether the timeline has a step of one of {@code types} at or after {@code since}. */
    boolean hasEventSince(String id, Collection<String> types, Instant since) {
        return jdbc.sql("select count(*) from appointment_events where appointment_id = :id and type in (:types) and at >= :since")
                .param("id", id)
                .param("types", types)
                .param("since", Rows.timestamp(since))
                .query(Integer.class)
                .single() > 0;
    }

    /** {@code condition} and {@code order} are fixed SQL written in this class; values come in {@code params}. */
    private List<String> due(String condition, String order, Instant now, Collection<String> doctorIds, int limit,
                             Map<String, ?> params) {
        if (doctorIds != null && doctorIds.isEmpty()) {
            return List.of();
        }
        String doctors = doctorIds == null ? "" : " and a.doctor_id in (:doctors)";
        JdbcClient.StatementSpec query = jdbc.sql("select a.id from appointments a where " + condition + doctors
                        + " order by " + order + ", a.id limit :limit")
                .params(params)
                .param("now", Rows.timestamp(now))
                .param("limit", limit);
        if (doctorIds != null) {
            query = query.param("doctors", doctorIds);
        }
        return query.query(String.class).list();
    }

    /** Whether the patient owns the appointment. */
    boolean belongsTo(String id, String patientId) {
        return jdbc.sql("select count(*) from appointments where id = :id and patient_id = :patient")
                .param("id", id)
                .param("patient", patientId)
                .query(Integer.class)
                .single() > 0;
    }

    Optional<KeyedBooking> bookingForKey(String patientId, String bookingKey) {
        return jdbc.sql("""
                        select id, booking_request_hash from appointments
                         where patient_id = :patient and booking_key = :key
                        """)
                .param("patient", patientId)
                .param("key", bookingKey)
                .query((rs, n) -> new KeyedBooking(rs.getString("id"), rs.getString("booking_request_hash")))
                .optional();
    }

    /**
     * Locks the patient's row until the transaction ends, so that checks across their bookings
     * (such as a first-booking coupon) run one booking at a time. It doesn't block other writes
     * that only refer to the patient.
     */
    void lockPatient(String patientId) {
        jdbc.sql("select id from patients where id = :patient for no key update")
                .param("patient", patientId)
                .query(String.class)
                .optional();
    }

    /** Whether the patient has booked before, for anyone in the family. Cancelled and declined visits don't count. */
    boolean hasBooked(String patientId) {
        return jdbc.sql("""
                        select exists (select 1 from appointments
                                        where patient_id = :patient and status not in ('cancelled', 'rejected'))
                        """)
                .param("patient", patientId)
                .query(Boolean.class)
                .single();
    }

    void insert(NewAppointment a) {
        Price price = a.price();
        jdbc.sql("""
                        insert into appointments (id, code, patient_id, member_id, patient_name, doctor_id, hospital_id, date,
                                                  time, duration_min, starts_at, ends_at, mode, status, reason, symptoms,
                                                  notes, shared_record_ids, fee, platform_fee, discount, coupon, total,
                                                  payment_status, reschedule_count, follow_up_of, reminder_minutes_before,
                                                  booking_key, booking_request_hash, created_at, updated_at)
                        values (:id, :code, :patient, :member, :patientName, :doctor, :hospital, :date,
                                :time, :duration, :startsAt, :endsAt, :mode, :status, :reason, %s,
                                :notes, %s, :fee, :platformFee, :discount, :coupon, :total,
                                :paymentStatus, 0, :followUpOf, :reminder,
                                :bookingKey, :bookingRequestHash, :at, :at)
                        """.formatted(DbJson.textArray("symptoms"), DbJson.textArray("records")))
                .param("id", a.id())
                .param("code", a.code())
                .param("patient", a.patientId())
                .param("member", a.memberId())
                .param("patientName", a.patientName())
                .param("doctor", a.doctorId())
                .param("hospital", a.hospitalId())
                .param("date", a.date())
                .param("time", a.time())
                .param("duration", a.durationMin())
                .param("startsAt", Rows.timestamp(a.startsAt()))
                .param("endsAt", Rows.timestamp(a.endsAt()))
                .param("mode", a.mode())
                .param("status", a.status())
                .param("reason", a.reason())
                .param("symptoms", json.write(a.symptoms()))
                .param("notes", a.notes())
                .param("records", json.write(a.sharedRecordIds()))
                .param("fee", price.fee())
                .param("platformFee", price.platformFee())
                .param("discount", price.discount())
                .param("coupon", price.coupon())
                .param("total", price.total())
                .param("paymentStatus", a.paymentStatus())
                .param("followUpOf", a.followUpOf())
                .param("reminder", a.reminderMinutesBefore())
                .param("bookingKey", a.bookingKey())
                .param("bookingRequestHash", a.bookingRequestHash())
                .param("at", Rows.timestamp(a.createdAt()))
                .update();
    }

    /** Adds a step to the timeline. */
    void event(String appointmentId, Instant at, String type, String by, String note) {
        jdbc.sql("insert into appointment_events (appointment_id, at, type, actor, note) values (:id, :at, :type, :by, :note)")
                .param("id", appointmentId)
                .param("at", Rows.timestamp(at))
                .param("type", type)
                .param("by", by)
                .param("note", note == null || note.length() <= 300 ? note : note.substring(0, 300))
                .update();
    }

    void setStatus(String id, String status, Instant now) {
        update(id, now, "status = :status", Map.of("status", status));
    }

    void setPaymentStatus(String id, String paymentStatus, Instant now) {
        update(id, now, "payment_status = :paymentStatus", Map.of("paymentStatus", paymentStatus));
    }

    void cancel(String id, String reason, String by, Instant now) {
        update(id, now, "status = 'cancelled', cancel_reason = :reason, cancelled_by = :by",
                Map.of("reason", reason, "by", by));
    }

    void reject(String id, String reason, Instant now) {
        update(id, now, "status = 'rejected', reject_reason = :reason", Map.of("reason", reason));
    }

    /** Moves the appointment; {@code countIt} adds one to the patient's reschedule count. */
    void move(String id, LocalDate date, LocalTime time, int durationMin, Instant startsAt, Instant endsAt,
              boolean countIt, Instant now) {
        Map<String, Object> params = new HashMap<>();
        params.put("date", date);
        params.put("time", time);
        params.put("duration", durationMin);
        params.put("startsAt", Rows.timestamp(startsAt));
        params.put("endsAt", Rows.timestamp(endsAt));
        params.put("add", countIt ? 1 : 0);
        update(id, now, """
                date = :date, time = :time, duration_min = :duration, starts_at = :startsAt, ends_at = :endsAt,
                reschedule_count = reschedule_count + :add""", params);
    }

    /** {@code set} is fixed SQL written in this class; values come in {@code params}. */
    private void update(String id, Instant now, String set, Map<String, ?> params) {
        jdbc.sql("update appointments set " + set + ", updated_at = :now, version = version + 1 where id = :id")
                .params(params)
                .param("now", Rows.timestamp(now))
                .param("id", id)
                .update();
    }

    void countPatientServed(String doctorId) {
        jdbc.sql("update doctors set patients_served = patients_served + 1 where id = :id").param("id", doctorId).update();
    }

    Optional<AppointmentView> view(String id) {
        return views(jdbc.sql(VIEW_COLUMNS + " where a.id = :id").param("id", id)).stream().findFirst();
    }

    /** One page of the owner's appointments: upcoming soonest first, otherwise latest first. */
    AppointmentPage page(Owner owner, String ownerId, ListFilter filter, Instant now) {
        StringBuilder where = new StringBuilder(" where ").append(owner.column).append(" = :owner");
        Map<String, Object> params = new HashMap<>();
        params.put("owner", ownerId);
        params.put("now", Rows.timestamp(now));
        switch (filter.scope()) {
            case "upcoming" -> where.append(" and ").append(UPCOMING);
            case "past" -> where.append(" and not ").append(UPCOMING);
            default -> {
            }
        }
        if (filter.status() != null) {
            where.append(" and a.status = :status");
            params.put("status", filter.status());
        }
        if (filter.date() != null) {
            where.append(" and a.date = :date");
            params.put("date", filter.date());
        }
        boolean soonestFirst = "upcoming".equals(filter.scope()) || filter.date() != null;
        String order = soonestFirst ? " order by a.starts_at, a.id" : " order by a.starts_at desc, a.id";

        int total = jdbc.sql("select count(*) from appointments a" + where)
                .params(params)
                .query(Integer.class)
                .single();
        List<AppointmentView> items = views(jdbc.sql(VIEW_COLUMNS + where + order + " limit :limit offset :offset")
                .params(params)
                .param("limit", filter.size())
                .param("offset", (long) filter.page() * filter.size()));
        return new AppointmentPage(items, filter.page(), filter.size(), total);
    }

    private List<AppointmentView> views(JdbcClient.StatementSpec query) {
        List<AppointmentView> rows = query.query((rs, n) -> view(rs)).list();
        if (rows.isEmpty()) {
            return rows;
        }
        Map<String, List<Event>> history = new HashMap<>();
        jdbc.sql("""
                        select appointment_id, at, type, actor, note from appointment_events
                         where appointment_id in (:ids) order by at, id
                        """)
                .param("ids", rows.stream().map(AppointmentView::id).toList())
                .query((rs, n) -> history.computeIfAbsent(rs.getString("appointment_id"), k -> new ArrayList<>())
                        .add(new Event(Rows.instant(rs, "at"), rs.getString("type"), rs.getString("actor"),
                                rs.getString("note"))))
                .list();
        Map<String, AppointmentView> out = new LinkedHashMap<>();
        rows.forEach(v -> out.put(v.id(), v.withHistory(history.getOrDefault(v.id(), List.of()))));
        return List.copyOf(out.values());
    }

    private static Appointment appointment(ResultSet rs) throws SQLException {
        return new Appointment(rs.getString("id"), rs.getString("code"), rs.getString("patient_id"),
                rs.getString("patient_user_id"), rs.getString("member_id"), rs.getString("patient_name"),
                rs.getString("doctor_id"), rs.getString("doctor_user_id"), rs.getString("doctor_name"),
                Rows.date(rs, "date"), Rows.time(rs, "time"), Rows.instant(rs, "starts_at"),
                Rows.instant(rs, "ends_at"), rs.getString("mode"), rs.getString("status"), rs.getInt("fee"),
                rs.getInt("platform_fee"), rs.getInt("discount"), rs.getString("coupon"), rs.getInt("total"),
                rs.getString("payment_status"), rs.getInt("reschedule_count"), rs.getString("hospital_name"),
                rs.getObject("reminder_minutes_before", Integer.class), Rows.instant(rs, "created_at"));
    }

    private static AppointmentView view(ResultSet rs) throws SQLException {
        return new AppointmentView(rs.getString("id"), rs.getString("code"), rs.getString("patient_id"),
                rs.getString("member_id"), rs.getString("patient_name"), rs.getString("doctor_id"),
                rs.getString("doctor_name"), rs.getString("hospital_id"), rs.getString("hospital_name"),
                Rows.date(rs, "date"), Rows.time(rs, "time").format(HH_MM), rs.getInt("duration_min"),
                Rows.instant(rs, "starts_at"), Rows.instant(rs, "ends_at"), rs.getString("mode"),
                rs.getString("status"), rs.getString("reason"), DbJson.strings(rs, "symptoms"), rs.getString("notes"),
                DbJson.strings(rs, "shared_record_ids"), rs.getInt("fee"), rs.getInt("platform_fee"),
                rs.getInt("discount"), rs.getString("coupon"), rs.getInt("total"), rs.getString("payment_status"),
                rs.getString("payment_id"), rs.getInt("reschedule_count"), List.of(), rs.getString("cancel_reason"),
                rs.getString("cancelled_by"), rs.getString("reject_reason"), rs.getString("follow_up_of"),
                Rows.date(rs, "follow_up_date"), rs.getString("prescription_id"),
                rs.getString("consultation_note_id"), rs.getString("review_id"),
                rs.getObject("reminder_minutes_before", Integer.class), Rows.instant(rs, "created_at"),
                Rows.instant(rs, "updated_at"));
    }
}

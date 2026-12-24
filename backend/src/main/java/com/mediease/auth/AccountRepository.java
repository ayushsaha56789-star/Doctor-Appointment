package com.mediease.auth;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Reads and writes {@code users} (and the patient row a registration creates). */
@Repository
class AccountRepository {

    private static final String SELECT = """
            select u.id, u.role, u.name, u.email, u.phone, u.password_hash, u.status, u.onboarded, u.created_at,
                   u.last_login_at, u.token_version, p.id as patient_id, d.id as doctor_id
            from users u
            left join patients p on p.user_id = u.id
            left join doctors d on d.user_id = u.id
            """;

    private final JdbcClient jdbc;

    AccountRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** {@code email} must already be lower-case; the unique index is on {@code lower(email)}. */
    Optional<Account> findByEmail(String email) {
        return jdbc.sql(SELECT + " where lower(u.email) = :email").param("email", email).query(this::map).optional();
    }

    Optional<Account> findById(String id) {
        return jdbc.sql(SELECT + " where u.id = :id").param("id", id).query(this::map).optional();
    }

    /**
     * The account, read with a share lock held until the transaction ends: a password change or a
     * suspension sent meanwhile waits for it, then sees what it wrote. Many may hold it at once.
     */
    Optional<Account> findShared(String id) {
        return jdbc.sql(SELECT + " where u.id = :id for share of u").param("id", id).query(this::map).optional();
    }

    /**
     * Locks the account until the transaction ends, if its password hash is still {@code checkedHash}.
     * A password change in progress is waited for, and then this answers false.
     */
    boolean lockIfPasswordIs(String id, String checkedHash) {
        return jdbc.sql("select id from users where id = :id and password_hash = :checked for no key update")
                .param("id", id).param("checked", checkedHash).query(String.class).optional().isPresent();
    }

    boolean emailTaken(String email) {
        return jdbc.sql("select exists (select 1 from users where lower(email) = :email)")
                .param("email", email).query(Boolean.class).single();
    }

    /** Creates a patient's login and their patient record, as the prototype's registration does. */
    void insertPatient(String userId, String patientId, NewPatient patient, String passwordHash, Instant now) {
        jdbc.sql("""
                        insert into users (id, role, name, email, phone, password_hash, status, onboarded, created_at)
                        values (:id, 'patient', :name, :email, :phone, :hash, 'active', false, :now)
                        """)
                .param("id", userId).param("name", patient.name()).param("email", patient.email())
                .param("phone", patient.phone()).param("hash", passwordHash).param("now", Timestamp.from(now))
                .update();
        jdbc.sql("""
                        insert into patients (id, user_id, name, gender, dob, phone, email, city, status, created_at)
                        values (:id, :userId, :name, :gender, :dob, :phone, :email, :city, 'active', :now)
                        """)
                .param("id", patientId).param("userId", userId).param("name", patient.name())
                .param("gender", patient.gender()).param("dob", patient.dob()).param("phone", patient.phone())
                .param("email", patient.email()).param("city", patient.city()).param("now", Timestamp.from(now))
                .update();
    }

    record NewPatient(String name, String email, String phone, String gender, LocalDate dob, String city) {
    }

    /** Creates a doctor's login; the caller adds their {@code doctors} row in the same transaction. */
    void insertDoctor(String userId, String name, String email, String phone, String passwordHash, Instant now) {
        jdbc.sql("""
                        insert into users (id, role, name, email, phone, password_hash, status, onboarded, created_at)
                        values (:id, 'doctor', :name, :email, :phone, :hash, 'active', true, :now)
                        """)
                .param("id", userId).param("name", name).param("email", email).param("phone", phone)
                .param("hash", passwordHash).param("now", Timestamp.from(now))
                .update();
    }

    /**
     * A new status, unless the account already has it. The token version goes up, so the access
     * tokens issued before it are refused. Waits for sign-ins reading the account with
     * {@link #findShared}, which then see the new status.
     *
     * @return the new token version, or empty when nothing changed or no account has this id
     */
    Optional<Integer> replaceStatus(String id, String status) {
        return jdbc.sql("""
                        update users
                        set status = :status, token_version = token_version + 1, version = version + 1
                        where id = :id and status <> :status
                        returning token_version
                        """)
                .param("status", status).param("id", id).query(Integer.class).optional();
    }

    void recordLogin(String id, Instant at) {
        jdbc.sql("update users set last_login_at = :at, version = version + 1 where id = :id")
                .param("at", Timestamp.from(at)).param("id", id).update();
    }

    /**
     * The same password, hashed again with today's settings: the account's sign-ins carry on. Call
     * after {@link #lockIfPasswordIs}, so a password changed meanwhile is never written back.
     */
    void rehashPassword(String id, String hash) {
        jdbc.sql("update users set password_hash = :hash, version = version + 1 where id = :id")
                .param("hash", hash).param("id", id).update();
    }

    /**
     * A new password. The token version goes up, so the access tokens issued before it are refused.
     *
     * @return the new token version
     */
    int replacePassword(String id, String hash) {
        return jdbc.sql("""
                        update users
                        set password_hash = :hash, token_version = token_version + 1, version = version + 1
                        where id = :id
                        returning token_version
                        """)
                .param("hash", hash).param("id", id).query(Integer.class).single();
    }

    /**
     * A new password, only if the hash is still {@code checkedHash}: of two changes sent at once,
     * the second finds the hash the first wrote and changes nothing.
     *
     * @return the new token version, or empty when the password was changed meanwhile
     */
    Optional<Integer> replacePassword(String id, String checkedHash, String hash) {
        return jdbc.sql("""
                        update users
                        set password_hash = :hash, token_version = token_version + 1, version = version + 1
                        where id = :id and password_hash = :checked
                        returning token_version
                        """)
                .param("hash", hash).param("id", id).param("checked", checkedHash).query(Integer.class).optional();
    }

    void setOnboarded(String id, boolean done) {
        jdbc.sql("update users set onboarded = :done, version = version + 1 where id = :id")
                .param("done", done).param("id", id).update();
    }

    private Account map(ResultSet rs, int row) throws SQLException {
        return new Account(rs.getString("id"),
                Role.fromValue(rs.getString("role")).orElseThrow(),
                rs.getString("name"), rs.getString("email"), rs.getString("phone"), rs.getString("password_hash"),
                rs.getString("status"), rs.getBoolean("onboarded"),
                instant(rs, "created_at"), instant(rs, "last_login_at"),
                rs.getString("patient_id"), rs.getString("doctor_id"), rs.getInt("token_version"));
    }

    static Instant instant(ResultSet rs, String column) throws SQLException {
        OffsetDateTime value = rs.getObject(column, OffsetDateTime.class);
        return value == null ? null : value.toInstant();
    }
}

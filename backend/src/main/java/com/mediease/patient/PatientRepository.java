package com.mediease.patient;

import com.mediease.common.db.DbJson;
import com.mediease.common.db.Rows;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** SQL for the patient profile ({@code patients}) and family members ({@code family_members}). */
@Repository
class PatientRepository {

    private static final String PROFILE_COLUMNS = """
            id, user_id, name, gender, dob, phone, email, city, address, blood_group, height_cm, weight_kg,
            allergies, conditions, current_medications, emergency_contact, insurance, created_at, status, version""";

    private static final String MEMBER_COLUMNS = """
            id, owner_id, name, relation, gender, dob, phone, blood_group, allergies, conditions, created_at, version""";

    private final JdbcClient jdbc;
    private final DbJson json;

    PatientRepository(JdbcClient jdbc, DbJson json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    // ---- Profile -----------------------------------------------------------------------------

    ProfileView profile(String patientId) {
        return jdbc.sql("select " + PROFILE_COLUMNS + " from patients where id = :id")
                .param("id", patientId)
                .query(this::profileRow)
                .single();
    }

    Optional<ProfileView> findProfile(String patientId) {
        return jdbc.sql("select " + PROFILE_COLUMNS + " from patients where id = :id")
                .param("id", patientId)
                .query(this::profileRow)
                .optional();
    }

    /** Takes the patient row's lock until the transaction ends, so per-patient limits hold under races. */
    void lock(String patientId) {
        jdbc.sql("select id from patients where id = :id for update").param("id", patientId).query(String.class).single();
    }

    boolean emailUsedByOther(String email, String userId) {
        return jdbc.sql("select exists (select 1 from users where lower(email) = lower(:email) and id <> :userId)")
                .param("email", email)
                .param("userId", userId)
                .query(Boolean.class)
                .single();
    }

    /** False when {@code version} is given and the profile has moved on. */
    boolean updateProfile(String patientId, ProfileRequest in) {
        String sql = """
                update patients set name = :name, email = :email, phone = :phone, gender = :gender, dob = :dob,
                       city = :city, address = :address, blood_group = :bloodGroup, height_cm = :heightCm,
                       weight_kg = :weightKg, allergies = %s, conditions = %s, current_medications = %s,
                       emergency_contact = %s, insurance = %s, version = version + 1
                where id = :id""".formatted(DbJson.textArray("allergies"), DbJson.textArray("conditions"),
                DbJson.textArray("medications"), DbJson.jsonb("emergencyContact"), DbJson.jsonb("insurance"));
        var statement = jdbc.sql(sql + (in.version() == null ? "" : " and version = :version"))
                .param("id", patientId)
                .param("name", in.name())
                .param("email", in.email())
                .param("phone", in.phone())
                .param("gender", in.gender())
                .param("dob", in.dob())
                .param("city", in.city())
                .param("address", in.address())
                .param("bloodGroup", in.bloodGroup())
                .param("heightCm", in.heightCm())
                .param("weightKg", in.weightKg())
                .param("allergies", json.write(in.allergies()))
                .param("conditions", json.write(in.conditions()))
                .param("medications", json.write(in.currentMedications()))
                .param("emergencyContact", json.write(in.emergencyContact()))
                .param("insurance", json.write(in.insurance()));
        if (in.version() != null) {
            statement = statement.param("version", in.version());
        }
        return statement.update() == 1;
    }

    /** Keeps the account's name, email and mobile number in step with the profile. */
    void updateAccount(String userId, String name, String email, String phone) {
        jdbc.sql("update users set name = :name, email = :email, phone = :phone, version = version + 1 where id = :id")
                .param("id", userId)
                .param("name", name)
                .param("email", email)
                .param("phone", phone)
                .update();
    }

    // ---- Family ------------------------------------------------------------------------------

    List<FamilyMemberView> activeMembers(String ownerId) {
        return jdbc.sql("select " + MEMBER_COLUMNS + """
                         from family_members where owner_id = :owner and removed_at is null
                        order by created_at, id""")
                .param("owner", ownerId)
                .query(this::memberRow)
                .list();
    }

    Optional<FamilyMemberView> activeMember(String ownerId, String id) {
        return jdbc.sql("select " + MEMBER_COLUMNS
                        + " from family_members where id = :id and owner_id = :owner and removed_at is null")
                .param("id", id)
                .param("owner", ownerId)
                .query(this::memberRow)
                .optional();
    }

    int countActiveMembers(String ownerId) {
        return jdbc.sql("select count(*) from family_members where owner_id = :owner and removed_at is null")
                .param("owner", ownerId)
                .query(Integer.class)
                .single();
    }

    void insertMember(String id, String ownerId, FamilyMemberRequest in, Instant now) {
        jdbc.sql("""
                        insert into family_members (id, owner_id, name, relation, gender, dob, phone, blood_group,
                                                    allergies, conditions, created_at)
                        values (:id, :owner, :name, :relation, :gender, :dob, :phone, :bloodGroup, %s, %s, :now)
                        """.formatted(DbJson.textArray("allergies"), DbJson.textArray("conditions")))
                .param("id", id)
                .param("owner", ownerId)
                .param("name", in.name())
                .param("relation", in.relation())
                .param("gender", in.gender())
                .param("dob", in.dob())
                .param("phone", in.phone())
                .param("bloodGroup", in.bloodGroup())
                .param("allergies", json.write(in.allergies()))
                .param("conditions", json.write(in.conditions()))
                .param("now", Rows.timestamp(now))
                .update();
    }

    /** False when the member is not the owner's, was removed, or (with a version) has moved on. */
    boolean updateMember(String ownerId, String id, FamilyMemberRequest in) {
        String sql = """
                update family_members set name = :name, relation = :relation, gender = :gender, dob = :dob,
                       phone = :phone, blood_group = :bloodGroup, allergies = %s, conditions = %s, version = version + 1
                where id = :id and owner_id = :owner and removed_at is null""".formatted(
                DbJson.textArray("allergies"), DbJson.textArray("conditions"));
        var statement = jdbc.sql(sql + (in.version() == null ? "" : " and version = :version"))
                .param("id", id)
                .param("owner", ownerId)
                .param("name", in.name())
                .param("relation", in.relation())
                .param("gender", in.gender())
                .param("dob", in.dob())
                .param("phone", in.phone())
                .param("bloodGroup", in.bloodGroup())
                .param("allergies", json.write(in.allergies()))
                .param("conditions", json.write(in.conditions()));
        if (in.version() != null) {
            statement = statement.param("version", in.version());
        }
        return statement.update() == 1;
    }

    /** The removed member's name, or empty when there was no such active member. */
    Optional<String> removeMember(String ownerId, String id, Instant now) {
        return jdbc.sql("""
                        update family_members set removed_at = :now, version = version + 1
                        where id = :id and owner_id = :owner and removed_at is null
                        returning name""")
                .param("id", id)
                .param("owner", ownerId)
                .param("now", Rows.timestamp(now))
                .query(String.class)
                .optional();
    }

    // ---- Rows --------------------------------------------------------------------------------

    private ProfileView profileRow(ResultSet rs, int n) throws SQLException {
        return new ProfileView(rs.getString("id"), rs.getString("user_id"), rs.getString("name"), rs.getString("gender"),
                Rows.date(rs, "dob"), rs.getString("phone"), rs.getString("email"), rs.getString("city"),
                rs.getString("address"), rs.getString("blood_group"), Rows.decimal(rs, "height_cm"),
                Rows.decimal(rs, "weight_kg"), DbJson.strings(rs, "allergies"), DbJson.strings(rs, "conditions"),
                DbJson.strings(rs, "current_medications"),
                json.read(rs.getString("emergency_contact"), EmergencyContact.class),
                json.read(rs.getString("insurance"), Insurance.class), Rows.instant(rs, "created_at"),
                rs.getString("status"), rs.getLong("version"));
    }

    private FamilyMemberView memberRow(ResultSet rs, int n) throws SQLException {
        return new FamilyMemberView(rs.getString("id"), rs.getString("owner_id"), rs.getString("name"),
                rs.getString("relation"), rs.getString("gender"), Rows.date(rs, "dob"), rs.getString("phone"),
                rs.getString("blood_group"), DbJson.strings(rs, "allergies"), DbJson.strings(rs, "conditions"),
                Rows.instant(rs, "created_at"), rs.getLong("version"));
    }
}

package com.mediease.demo;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.mediease.common.time.ClinicTime;
import com.mediease.support.IntegrationTest;
import java.io.InputStream;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;

/** The DEMO DATA in PostgreSQL matches the prototype's seed, with its dates moved to today. */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class DemoDataSeederTest extends IntegrationTest {

    @Autowired
    private JsonMapper jsonMapper;
    @Autowired
    private PasswordEncoder passwordEncoder;
    @Autowired
    private DemoDataSeeder seeder;
    @Autowired
    private DemoStatus demoStatus;
    @Autowired
    private PlatformTransactionManager transactionManager;

    private Map<String, List<Map<String, Object>>> seed;
    private String demoPassword;
    private long shiftDays;

    @BeforeAll
    @SuppressWarnings("unchecked")
    void readSeed() throws Exception {
        try (InputStream in = new ClassPathResource(DemoDataSeeder.SEED_PATH).getInputStream()) {
            Map<String, Object> file = jsonMapper.readValue(in, Map.class);
            seed = (Map<String, List<Map<String, Object>>>) file.get("db");
            demoPassword = (String) file.get("demoPassword");
            LocalDate anchorDay = LocalDate.ofInstant(Instant.parse((String) file.get("anchor")), ClinicTime.INDIA);
            shiftDays = ChronoUnit.DAYS.between(anchorDay, LocalDate.now(ClinicTime.INDIA));
        }
    }

    @Test
    void everyRowOfTheSeedIsLoaded() {
        Map<String, String> tables = Map.ofEntries(
                Map.entry("users", "users"), Map.entry("patients", "patients"), Map.entry("family", "family_members"),
                Map.entry("specializations", "specializations"), Map.entry("hospitals", "hospitals"),
                Map.entry("doctors", "doctors"), Map.entry("appointments", "appointments"),
                Map.entry("payments", "payments"), Map.entry("prescriptions", "prescriptions"),
                Map.entry("consultationNotes", "consultation_notes"), Map.entry("records", "medical_records"),
                Map.entry("reviews", "reviews"), Map.entry("notifications", "notifications"),
                Map.entry("reminders", "reminders"), Map.entry("medicines", "medicine_schedules"),
                Map.entry("activity", "activity_log"), Map.entry("tickets", "support_tickets"));
        // Other tests share the database and add rows of their own (accounts, activity), so count the seed's ids.
        tables.forEach((collection, table) -> {
            List<String> ids = seed.get(collection).stream().map(row -> (String) row.get("id")).toList();
            assertThat(jdbc.sql("select count(*) from " + table + " where id in (:ids)").param("ids", ids)
                    .query(Long.class).single()).as(table).isEqualTo(ids.size());
        });

        // Bookings and other tests add events, dose logs and shares of their own, so count those of the seed's rows.
        assertThat(countOf("select count(*) from appointment_events where appointment_id in (:ids)", "appointments"))
                .isEqualTo(nested("appointments", "history"));
        assertThat(countOf("select count(*) from dose_logs where medicine_id in (:ids)", "medicines"))
                .isEqualTo(nested("medicines", "log"));
        assertThat(jdbc.sql("select count(*) from record_shares where record_id in (:records) and doctor_id in (:doctors)")
                .param("records", seedIds("records")).param("doctors", seedIds("doctors"))
                .query(Long.class).single()).isEqualTo(nested("records", "sharedWithDoctorIds"));
        assertThat(count("select count(*) from payments where not simulated")).isZero();
    }

    @Test
    void everyAccountHasTheDemoPasswordAsABcryptHash() {
        List<String> ids = seed.get("users").stream().map(row -> (String) row.get("id")).toList();
        List<String> hashes = jdbc.sql("select distinct password_hash from users where id in (:ids)").param("ids", ids)
                .query(String.class).list();
        assertThat(hashes).hasSize(1);
        assertThat(hashes.getFirst()).startsWith("{bcrypt}");
        assertThat(passwordEncoder.matches(demoPassword, hashes.getFirst())).isTrue();
        assertThat(passwordEncoder.matches("wrong-password", hashes.getFirst())).isFalse();
    }

    @Test
    void datesMoveSoTheSeedsTodayIsToday() {
        Map<String, Object> first = seed.get("appointments").getFirst();
        LocalDate seeded = LocalDate.parse((String) first.get("date"));
        LocalDate loaded = jdbc.sql("select date from appointments where id = :id")
                .param("id", first.get("id")).query(LocalDate.class).single();
        assertThat(loaded).isEqualTo(seeded.plusDays(shiftDays));

        LocalDate anchorDay = LocalDate.now(ClinicTime.INDIA).minusDays(shiftDays);
        long onAnchorDay = seed.get("appointments").stream().filter(a -> anchorDay.toString().equals(a.get("date"))).count();
        assertThat(onAnchorDay).isPositive();
        assertThat(jdbc.sql("select count(*) from appointments where date = :today and id in (:ids)")
                .param("today", LocalDate.now(ClinicTime.INDIA)).param("ids", seedIds("appointments"))
                .query(Long.class).single()).isEqualTo(onAnchorDay);
    }

    @Test
    void datesOfBirthDoNotMove() {
        Map<String, Object> patient = seed.get("patients").getFirst();
        LocalDate dob = jdbc.sql("select dob from patients where id = :id").param("id", patient.get("id"))
                .query(LocalDate.class).single();
        assertThat(dob).isEqualTo(LocalDate.parse((String) patient.get("dob")));
    }

    @Test
    void noTimestampIsInTheFuture() {
        for (String query : List.of(
                "select count(*) from users where created_at > now() or last_login_at > now()",
                "select count(*) from appointments where created_at > now() or updated_at > now()",
                "select count(*) from appointment_events where at > now()",
                "select count(*) from payments where created_at > now() or refunded_at > now()",
                "select count(*) from notifications where created_at > now()",
                "select count(*) from dose_logs where at > now()",
                "select count(*) from activity_log where at > now()",
                "select count(*) from support_tickets where updated_at > now()")) {
            assertThat(count(query)).as(query).isZero();
        }
    }

    @Test
    void startsAtIsTheWallClockTimeInTheHospitalsZone() {
        // The seed's rows only: other test classes share the database and move their own visits'
        // times directly, and they may run first.
        assertThat(countOf("""
                select count(*) from appointments a join hospitals h on h.id = a.hospital_id
                where a.id in (:ids)
                  and ((a.starts_at at time zone h.time_zone) <> (a.date + a.time)
                       or a.ends_at <> a.starts_at + make_interval(mins => a.duration_min))
                """, "appointments")).isZero();
        assertThat(count("select count(*) from hospitals where time_zone <> 'Asia/Kolkata'")).isZero();
    }

    @Test
    void listsAndNestedFieldsArriveIntact() {
        Map<String, Object> patient = seed.get("patients").getFirst();
        List<String> allergies = jdbc.sql("select unnest(allergies) from patients where id = :id")
                .param("id", patient.get("id")).query(String.class).list();
        assertThat(allergies).isEqualTo(patient.get("allergies"));

        Map<String, Object> record = seed.get("records").stream().filter(r -> r.get("file") != null).findFirst().orElseThrow();
        @SuppressWarnings("unchecked")
        Map<String, Object> file = (Map<String, Object>) record.get("file");
        Map<String, Object> row = jdbc.sql("select file_name, file_mime from medical_records where id = :id")
                .param("id", record.get("id")).query().singleRow();
        assertThat(row).containsEntry("file_name", file.get("name")).containsEntry("file_mime", file.get("mime"));

        // The seed's reviews only, since other test classes reply to reviews of their own.
        assertThat(countOf("select count(*) from reviews where id in (:ids) and reply_text is not null", "reviews"))
                .isEqualTo(seed.get("reviews").stream().filter(r -> r.get("doctorReply") != null).count());
        assertThat(count("select count(*) from specializations where name ->> 'hi' is null")).isZero();
    }

    @Test
    void theDatabaseRefusesOverlappingBookingsForADoctor() {
        String copyOfAConfirmedVisit = """
                insert into appointments (id, code, patient_id, patient_name, doctor_id, hospital_id, date, time, duration_min,
                                          starts_at, ends_at, mode, status, reason, fee, platform_fee, total, payment_status,
                                          created_at, updated_at)
                select :id, :code, patient_id, patient_name, doctor_id, hospital_id, date, time, duration_min,
                       starts_at + interval '5 minutes', ends_at + interval '5 minutes', mode, :status, reason, fee,
                       platform_fee, total, payment_status, created_at, updated_at
                from appointments where status = 'confirmed' order by id limit 1
                """;
        assertThatThrownBy(() -> jdbc.sql(copyOfAConfirmedVisit)
                .param("id", "a-overlap-test").param("code", "ME-TEST1").param("status", "pending").update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .satisfies(e -> assertThat(((SQLException) ((DataIntegrityViolationException) e).getMostSpecificCause())
                        .getSQLState()).isEqualTo("23P01"));

        // A cancelled visit does not hold the time, so it may overlap. Rolled back to leave the data as seeded.
        new TransactionTemplate(transactionManager).executeWithoutResult(tx -> {
            int inserted = jdbc.sql(copyOfAConfirmedVisit)
                    .param("id", "a-overlap-test").param("code", "ME-TEST2").param("status", "cancelled").update();
            assertThat(inserted).isOne();
            tx.setRollbackOnly();
        });
        assertThat(count("select count(*) from appointments where id = 'a-overlap-test'")).isZero();
    }

    @Test
    void runningAgainChangesNothing() {
        long users = count("select count(*) from users");
        long appointments = count("select count(*) from appointments");
        seeder.run(new DefaultApplicationArguments());
        assertThat(count("select count(*) from users")).isEqualTo(users);
        assertThat(count("select count(*) from appointments")).isEqualTo(appointments);
    }

    @Test
    void theLoadIsRecorded() {
        DemoStatus.Seeded seeded = demoStatus.current().orElseThrow();
        assertThat(seeded.shiftDays()).isEqualTo(shiftDays);
        assertThat(seeded.seededAt()).isBeforeOrEqualTo(Instant.now());
        assertThat(seeded.accounts()).extracting(DemoStatus.Account::role).containsExactlyInAnyOrder("patient", "doctor", "admin");
    }

    private long count(String sql) {
        return jdbc.sql(sql).query(Long.class).single();
    }

    /** A count over the ids of one of the seed's collections, bound as {@code :ids}. */
    private long countOf(String sql, String collection) {
        return jdbc.sql(sql).param("ids", seedIds(collection)).query(Long.class).single();
    }

    private List<String> seedIds(String collection) {
        return seed.get(collection).stream().map(row -> (String) row.get("id")).toList();
    }

    private long nested(String collection, String listField) {
        return seed.get(collection).stream()
                .mapToLong(row -> row.get(listField) instanceof List<?> list ? list.size() : 0)
                .sum();
    }
}

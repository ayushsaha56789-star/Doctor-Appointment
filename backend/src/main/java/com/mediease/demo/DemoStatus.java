package com.mediease.demo;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Whether the database holds the DEMO DATA, from the {@code demo.seeded} row that
 * {@link DemoDataSeeder} writes. Read once and cached: it only changes when the seeder runs.
 */
@Component
public class DemoStatus {

    static final String META_KEY = "demo.seeded";

    private final JdbcClient jdbc;
    private final JsonMapper jsonMapper;
    private volatile Optional<Seeded> cached;

    public DemoStatus(JdbcClient jdbc, JsonMapper jsonMapper) {
        this.jdbc = jdbc;
        this.jsonMapper = jsonMapper;
    }

    /** What was loaded and when. {@code shiftDays} is how far the dates were moved to make them current. */
    public record Seeded(Instant seededAt, Instant anchor, long shiftDays, List<Account> accounts) {
    }

    /** A demo sign-in shown on the login page. Every demo account uses the same demo password. */
    public record Account(String role, String email) {
    }

    public Optional<Seeded> current() {
        Optional<Seeded> value = cached;
        if (value == null) {
            value = load();
            cached = value;
        }
        return value;
    }

    void refresh() {
        cached = load();
    }

    private Optional<Seeded> load() {
        return jdbc.sql("select value::text from app_meta where key = :key")
                .param("key", META_KEY)
                .query(String.class)
                .optional()
                .map(json -> jsonMapper.readValue(json, Seeded.class));
    }
}

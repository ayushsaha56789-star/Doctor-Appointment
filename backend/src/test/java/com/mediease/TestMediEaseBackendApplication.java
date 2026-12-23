package com.mediease;

import org.springframework.boot.SpringApplication;

/**
 * Runs the backend against a throwaway embedded PostgreSQL loaded with DEMO DATA, with no database
 * setup at all: {@code ./mvnw spring-boot:test-run}. Everything is lost when it stops.
 */
public class TestMediEaseBackendApplication {

    public static void main(String[] args) {
        SpringApplication.from(MediEaseBackendApplication::main).with(EmbeddedPostgresConfiguration.class).run(args);
    }
}

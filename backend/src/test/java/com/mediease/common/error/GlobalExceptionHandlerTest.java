package com.mediease.common.error;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.sql.SQLException;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;

class GlobalExceptionHandlerTest {

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();
    private final MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/doctors/d1/reviews");

    @Test
    void aValueTheDatabaseRejectsIsNotAConflict() {
        // What PostgreSQL says to OFFSET -2147483648, a page number that overflowed.
        DataIntegrityViolationException ex = new DataIntegrityViolationException("bad SQL",
                new SQLException("ERROR: OFFSET must not be negative", "2201X"));
        assertThat(handler.handleDataIntegrity(ex, request).getStatusCode().value()).isEqualTo(500);
    }

    @Test
    void aRaceOnAConstraintIsStillAConflict() {
        DataIntegrityViolationException unique = new DataIntegrityViolationException("dup",
                new SQLException("duplicate key value violates unique constraint \"some_key\"", "23505"));
        assertThat(handler.handleDataIntegrity(unique, request).getStatusCode().value()).isEqualTo(409);
        DataIntegrityViolationException slot = new DataIntegrityViolationException("overlap",
                new SQLException("conflicting key value violates exclusion constraint", "23P01"));
        assertThat(handler.handleDataIntegrity(slot, request).getBody().error().code())
                .isEqualTo(ErrorCode.SLOT_TAKEN.code());
    }

    @Test
    void aClientThatWentAwayGetsNothing() {
        AsyncRequestNotUsableException gone = new AsyncRequestNotUsableException(
                "Servlet container error notification for disconnected client",
                new IOException("An established connection was aborted"));
        assertThat(handler.handleClientGone(gone, request)).isNull();
    }
}

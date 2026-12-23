package com.mediease.common.error;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.sql.SQLException;
import org.junit.jupiter.api.Test;
import org.postgresql.util.PSQLException;
import org.postgresql.util.ServerErrorMessage;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.PessimisticLockingFailureException;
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
    void theLoserOfADeadlockedSlotRaceHearsTheSlotWasTaken() {
        // Built by the driver itself, so the test sees the message as PostgreSQL's error reaches us.
        PessimisticLockingFailureException slot = new PessimisticLockingFailureException("deadlock",
                new PSQLException(new ServerErrorMessage("SERROR\0C40P01\0Mdeadlock detected\0"
                        + "Wwhile checking exclusion constraint on tuple (14,6) in relation \"appointments\"\0")));
        var res = handler.handleLockFailure(slot, request);
        assertThat(res.getStatusCode().value()).isEqualTo(409);
        assertThat(res.getBody().error().code()).isEqualTo(ErrorCode.SLOT_TAKEN.code());

        PessimisticLockingFailureException other = new PessimisticLockingFailureException("serialization",
                new PSQLException(new ServerErrorMessage("SERROR\0C40001\0Mcould not serialize access\0")));
        assertThat(handler.handleLockFailure(other, request).getBody().error().code())
                .isEqualTo(ErrorCode.CONFLICT.code());
    }

    @Test
    void aClientThatWentAwayGetsNothing() {
        AsyncRequestNotUsableException gone = new AsyncRequestNotUsableException(
                "Servlet container error notification for disconnected client",
                new IOException("An established connection was aborted"));
        assertThat(handler.handleClientGone(gone, request)).isNull();
    }
}

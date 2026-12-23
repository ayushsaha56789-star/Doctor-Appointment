package com.mediease.patient;

import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;

/**
 * Finds the patient record of the signed-in account. Every {@code /api/patient/**} request
 * already carries a patient token (SecurityConfig); every patient account has a patient record.
 */
@Component
public class CurrentPatient {

    private final JdbcClient jdbc;

    CurrentPatient(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public PatientRef require(Jwt jwt) {
        return jdbc.sql("select id, user_id, name from patients where user_id = :userId")
                .param("userId", jwt.getSubject())
                .query((rs, n) -> new PatientRef(rs.getString("id"), rs.getString("user_id"), rs.getString("name")))
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.SIGNED_OUT));
    }
}

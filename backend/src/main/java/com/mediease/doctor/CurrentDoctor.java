package com.mediease.doctor;

import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;

/**
 * Finds the doctor record of the signed-in account. Every {@code /api/doctor/**} request already
 * carries a doctor token (SecurityConfig); every doctor account has a doctor record.
 */
@Component
public class CurrentDoctor {

    private final JdbcClient jdbc;

    CurrentDoctor(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public DoctorRef require(Jwt jwt) {
        return jdbc.sql("select id, user_id, name from doctors where user_id = :userId")
                .param("userId", jwt.getSubject())
                .query((rs, n) -> new DoctorRef(rs.getString("id"), rs.getString("user_id"), rs.getString("name")))
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.SIGNED_OUT));
    }
}

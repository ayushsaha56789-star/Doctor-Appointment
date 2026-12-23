package com.mediease.admin;

import com.mediease.activity.ActivityLog.Actor;
import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;

/**
 * The signed-in admin, as the activity log names them. Every {@code /api/admin/**} request
 * already carries an admin token (SecurityConfig).
 */
@Component
class CurrentAdmin {

    private final JdbcClient jdbc;

    CurrentAdmin(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    Actor require(Jwt jwt) {
        return jdbc.sql("select id, name from users where id = :id and role = 'admin'")
                .param("id", jwt.getSubject())
                .query((rs, n) -> new Actor(rs.getString("id"), rs.getString("name"), "admin"))
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.SIGNED_OUT));
    }
}

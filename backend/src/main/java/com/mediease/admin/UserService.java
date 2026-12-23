package com.mediease.admin;

import com.mediease.common.db.Rows;
import com.mediease.common.error.ApiException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Accounts for the admin users page. */
@Service
class UserService {

    static final List<String> ROLES = List.of("patient", "doctor", "admin");
    static final List<String> STATUSES = List.of("active", "suspended");
    static final int PAGE_SIZE = 10;

    private static final String SELECT = """
            select u.id, u.role, u.name, u.email, u.phone, u.status, u.onboarded, u.created_at, u.last_login_at,
                   p.id as patient_id, d.id as doctor_id
              from users u
              left join patients p on p.user_id = u.id
              left join doctors d on d.user_id = u.id
            """;

    private final JdbcClient jdbc;

    UserService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    AdminUserPage list(String role, String status, String q, int page, int size) {
        Where where = new Where()
                .and("u.role = :role", "role", role)
                .and("u.status = :status", "status", status)
                .search("concat_ws(' ', u.name, u.email, u.phone)", q);
        int total = jdbc.sql("select count(*) from users u where " + where.sql())
                .params(where.params()).query(Integer.class).single();
        List<AdminUser> items = jdbc.sql(SELECT + " where " + where.sql()
                        + " order by u.created_at desc, u.id limit :limit offset :offset")
                .params(where.params())
                .param("limit", size)
                .param("offset", Paging.offset(page, size))
                .query((rs, n) -> row(rs))
                .list();
        AdminUserPage.Roles roles = jdbc.sql("""
                        select count(*) as all_users, count(*) filter (where role = 'patient') as patients,
                               count(*) filter (where role = 'doctor') as doctors,
                               count(*) filter (where role = 'admin') as admins
                          from users
                        """)
                .query((rs, n) -> new AdminUserPage.Roles(rs.getInt("all_users"), rs.getInt("patients"),
                        rs.getInt("doctors"), rs.getInt("admins")))
                .single();
        return new AdminUserPage(items, Paging.page(page), size, total, roles);
    }

    @Transactional(readOnly = true)
    AdminUser get(String id) {
        return find(id);
    }

    private AdminUser find(String id) {
        return jdbc.sql(SELECT + " where u.id = :id").param("id", id).query((rs, n) -> row(rs))
                .optional().orElseThrow(UserService::notFound);
    }

    static ApiException notFound() {
        return ApiException.notFound("Account not found.", "खाता नहीं मिला।");
    }

    private static AdminUser row(ResultSet rs) throws SQLException {
        return new AdminUser(rs.getString("id"), rs.getString("role"), rs.getString("name"), rs.getString("email"),
                rs.getString("phone"), rs.getString("status"), rs.getBoolean("onboarded"),
                Rows.instant(rs, "created_at"), Rows.instant(rs, "last_login_at"), rs.getString("patient_id"),
                rs.getString("doctor_id"));
    }
}

package com.mediease.admin;

import com.mediease.activity.ActivityLog;
import com.mediease.activity.ActivityLog.Actor;
import com.mediease.activity.ActivityLog.Level;
import com.mediease.auth.AccountAdmin;
import com.mediease.common.api.L10n;
import com.mediease.common.db.Rows;
import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Accounts for the admin users page: list, suspend or reactivate, and send a reset link. */
@Service
class UserService {

    static final List<String> ROLES = List.of("patient", "doctor", "admin");
    static final List<String> STATUSES = List.of("active", "suspended");
    static final int PAGE_SIZE = 10;

    private static final L10n SELF = L10n.of("You can’t suspend your own account.", "आप अपना खाता निलंबित नहीं कर सकते।");
    private static final L10n SUSPENDED = L10n.of("Reactivate this account before sending a reset link.",
            "रीसेट लिंक भेजने से पहले यह खाता फिर से चालू करें।");

    private static final String SELECT = """
            select u.id, u.role, u.name, u.email, u.phone, u.status, u.onboarded, u.created_at, u.last_login_at,
                   p.id as patient_id, d.id as doctor_id
              from users u
              left join patients p on p.user_id = u.id
              left join doctors d on d.user_id = u.id
            """;

    private final JdbcClient jdbc;
    private final AccountAdmin accounts;
    private final ActivityLog activity;

    UserService(JdbcClient jdbc, AccountAdmin accounts, ActivityLog activity) {
        this.jdbc = jdbc;
        this.accounts = accounts;
        this.activity = activity;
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

    /**
     * Suspends or reactivates an account. Its sign-ins end either way. A patient's record follows
     * (inactive while suspended). An active doctor stops being bookable while suspended and is
     * bookable again on reactivation. A doctor an admin had deactivated stays inactive, and one
     * still waiting for approval stays waiting. So does a doctor whose status an admin changed
     * while the account was suspended. The same status again changes nothing.
     */
    @Transactional
    AdminUser setStatus(Actor actor, String id, String status) {
        if (!STATUSES.contains(status)) {
            throw ApiException.invalidFields(Map.of("status", "Choose active or suspended."));
        }
        if (id.equals(actor.id())) {
            throw new ApiException(ErrorCode.SELF, SELF);
        }
        AdminUser user = lock(id);
        if (!accounts.setStatus(id, status)) {
            return user;
        }
        boolean active = "active".equals(status);
        jdbc.sql("update patients set status = :status, version = version + 1 where user_id = :id")
                .param("status", active ? "active" : "inactive").param("id", id).update();
        if (active) {
            jdbc.sql("""
                            update doctors set status = 'active', active_before_suspension = false, version = version + 1
                             where user_id = :id and active_before_suspension and status = 'inactive'
                            """)
                    .param("id", id).update();
            jdbc.sql("update doctors set active_before_suspension = false where user_id = :id and active_before_suspension")
                    .param("id", id).update();
        } else {
            jdbc.sql("""
                            update doctors set status = 'inactive', active_before_suspension = true, version = version + 1
                             where user_id = :id and status = 'active'
                            """)
                    .param("id", id).update();
        }
        activity.record(actor, active ? "user.reactivated" : "user.suspended", user.name(), user.email(),
                active ? Level.INFO : Level.WARNING);
        return find(id);
    }

    /**
     * Records a reset link for the account in the email outbox, as "forgot password" does. Its
     * password stays as it is until the link is used.
     */
    @Transactional
    void sendPasswordReset(Actor actor, String id) {
        AdminUser user = lock(id);
        if (!accounts.sendPasswordReset(id)) {
            throw new ApiException(ErrorCode.NOT_ACTIVE, SUSPENDED);
        }
        activity.record(actor, "user.password-reset", user.name(), "Reset link recorded in the outbox", Level.WARNING);
    }

    private AdminUser lock(String id) {
        jdbc.sql("select id from users where id = :id for update").param("id", id).query(String.class)
                .optional().orElseThrow(UserService::notFound);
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

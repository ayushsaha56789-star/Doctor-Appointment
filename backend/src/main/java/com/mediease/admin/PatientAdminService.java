package com.mediease.admin;

import com.mediease.activity.ActivityLog;
import com.mediease.activity.ActivityLog.Actor;
import com.mediease.activity.ActivityLog.Level;
import com.mediease.auth.AccountAdmin;
import com.mediease.common.db.Rows;
import com.mediease.common.error.ApiException;
import com.mediease.patient.PatientDirectory;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Patients for the admin patients page. */
@Service
class PatientAdminService {

    static final List<String> STATUSES = List.of("active", "inactive");
    static final int PAGE_SIZE = 10;
    static final int RECENT = 5;

    private final JdbcClient jdbc;
    private final PatientDirectory directory;
    private final AccountAdmin accounts;
    private final ActivityLog activity;

    PatientAdminService(JdbcClient jdbc, PatientDirectory directory, AccountAdmin accounts, ActivityLog activity) {
        this.jdbc = jdbc;
        this.directory = directory;
        this.accounts = accounts;
        this.activity = activity;
    }

    @Transactional(readOnly = true)
    AdminPatientPage list(String status, String city, String q, int page, int size) {
        Where where = new Where()
                .and("p.status = :status", "status", status)
                .and("p.city = :city", "city", city)
                .search("concat_ws(' ', p.name, p.email, p.phone, p.city)", q);
        int total = jdbc.sql("select count(*) from patients p where " + where.sql())
                .params(where.params()).query(Integer.class).single();
        List<AdminPatient> items = jdbc.sql("""
                        select p.id, p.user_id, p.name, p.email, p.phone, p.gender, p.dob, p.city, p.blood_group,
                               p.status, p.created_at,
                               (select count(*) from appointments a where a.patient_id = p.id) as visits
                          from patients p where\s""" + where.sql() + """
                         order by p.created_at desc, p.id limit :limit offset :offset""")
                .params(where.params())
                .param("limit", size)
                .param("offset", Paging.offset(page, size))
                .query((rs, n) -> new AdminPatient(rs.getString("id"), rs.getString("user_id"), rs.getString("name"),
                        rs.getString("email"), rs.getString("phone"), rs.getString("gender"), Rows.date(rs, "dob"),
                        rs.getString("city"), rs.getString("blood_group"), rs.getString("status"),
                        Rows.instant(rs, "created_at"), rs.getInt("visits")))
                .list();
        AdminPatientPage.Statuses statuses = jdbc.sql("""
                        select count(*) as all_patients, count(*) filter (where status = 'active') as active,
                               count(*) filter (where status = 'inactive') as inactive
                          from patients
                        """)
                .query((rs, n) -> new AdminPatientPage.Statuses(rs.getInt("all_patients"), rs.getInt("active"),
                        rs.getInt("inactive")))
                .single();
        List<String> cities = jdbc.sql("select distinct city from patients where city is not null and city <> '' order by city")
                .query(String.class).list();
        return new AdminPatientPage(items, Paging.page(page), size, total, statuses, cities);
    }

    @Transactional(readOnly = true)
    AdminPatientDetail get(String id) {
        var profile = directory.profile(id).orElseThrow(PatientAdminService::notFound);
        String accountStatus = jdbc.sql("select status from users where id = :id")
                .param("id", profile.userId()).query(String.class).single();
        AdminPatientDetail.Visits visits = jdbc.sql("""
                        select count(*) as all_visits,
                               count(*) filter (where status in ('pending', 'confirmed')) as upcoming,
                               count(*) filter (where status = 'completed') as completed,
                               count(*) filter (where status in ('cancelled', 'rejected')) as cancelled,
                               count(*) filter (where status = 'no-show') as no_show
                          from appointments where patient_id = :id
                        """)
                .param("id", id)
                .query((rs, n) -> new AdminPatientDetail.Visits(rs.getInt("all_visits"), rs.getInt("upcoming"),
                        rs.getInt("completed"), rs.getInt("cancelled"), rs.getInt("no_show")))
                .single();
        List<AdminAppointment> recent = jdbc.sql(AppointmentQueries.SELECT + " where a.patient_id = :id"
                        + AppointmentQueries.ORDER + " limit " + RECENT)
                .param("id", id)
                .query((rs, n) -> AppointmentQueries.row(rs))
                .list();
        return new AdminPatientDetail(profile, accountStatus, visits, directory.family(id), recent);
    }

    /**
     * Activates or deactivates a patient. Their account follows: an inactive patient's account is
     * suspended and signed out, and reactivating the patient reactivates it.
     */
    @Transactional
    AdminPatientDetail setStatus(Actor actor, String id, String status) {
        if (!STATUSES.contains(status)) {
            throw ApiException.invalidFields(Map.of("status", "Choose active or inactive."));
        }
        record Row(String userId, String name, String status) {
        }
        Row patient = jdbc.sql("select user_id, name, status from patients where id = :id for update")
                .param("id", id)
                .query((rs, n) -> new Row(rs.getString("user_id"), rs.getString("name"), rs.getString("status")))
                .optional().orElseThrow(PatientAdminService::notFound);
        boolean active = "active".equals(status);
        boolean changed = !patient.status().equals(status);
        if (changed) {
            jdbc.sql("update patients set status = :status, version = version + 1 where id = :id")
                    .param("status", status).param("id", id).update();
        }
        changed |= accounts.setStatus(patient.userId(), active ? "active" : "suspended");
        if (changed) {
            activity.record(actor, active ? "patient.activated" : "patient.deactivated", patient.name(), null,
                    active ? Level.INFO : Level.WARNING);
        }
        return get(id);
    }

    static ApiException notFound() {
        return ApiException.notFound("Patient not found.", "मरीज़ नहीं मिला।");
    }
}

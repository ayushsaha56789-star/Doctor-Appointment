package com.mediease.admin;

import com.mediease.activity.ActivityLog;
import com.mediease.activity.ActivityLog.Actor;
import com.mediease.activity.ActivityLog.Level;
import com.mediease.common.api.L10n;
import com.mediease.common.db.DbJson;
import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import com.mediease.common.text.TextInputs;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.text.Normalizer;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Specializations for the admin page: every one, hidden ones included, and adding or editing one.
 * They are never deleted (doctors and bookings refer to them); hiding one takes it off the app.
 */
@Service
class SpecializationAdminService {

    static final List<String> ICONS = List.of("stethoscope", "heart-pulse", "scan-face", "baby", "bone", "venus",
            "brain", "ear", "eye", "heart-handshake", "tooth", "salad", "activity", "ambulance", "bandage", "bed",
            "briefcase-medical", "cross", "dna", "droplet", "droplets", "flask-conical", "footprints", "glasses",
            "hand-heart", "heart", "hospital", "microscope", "pill", "scale", "scan-line", "syringe", "test-tube",
            "thermometer", "smile", "person-standing", "accessibility");
    static final List<String> TONES = List.of("teal", "green", "blue", "amber", "red", "purple", "pink", "navy");
    static final int MAX_ID = 40;

    private static final String SELECT = """
            select s.*,
                   (select count(*) from doctors d where d.specialization_id = s.id and d.status = 'active') as active_doctors,
                   (select count(*) from doctors d where d.specialization_id = s.id) as doctors
              from specializations s
            """;

    private final JdbcClient jdbc;
    private final DbJson json;
    private final ActivityLog activity;

    SpecializationAdminService(JdbcClient jdbc, DbJson json, ActivityLog activity) {
        this.jdbc = jdbc;
        this.json = json;
        this.activity = activity;
    }

    @Transactional(readOnly = true)
    List<AdminSpecialization> list() {
        return jdbc.sql(SELECT + " order by s.sort_order, s.id").query((rs, n) -> row(rs)).list();
    }

    @Transactional(readOnly = true)
    AdminSpecialization get(String id) {
        return find(id);
    }

    /** Adds a specialization, with an id made from its English name, after the others. */
    @Transactional
    AdminSpecialization create(Actor actor, SpecializationRequest in) {
        // One at a time, so two new specializations can't take the same id or name.
        jdbc.sql("lock table specializations in share row exclusive mode").update();
        Checked form = check(in, null);
        String id = freeId(slug(form.name().en()));
        jdbc.sql("""
                        insert into specializations (id, name, specialist, description, icon, tone, common_concerns,
                                                     active, sort_order)
                        values (:id, %s, %s, %s, :icon, :tone, '[]',  :active,
                                (select coalesce(max(sort_order), 0) + 1 from specializations))
                        """.formatted(DbJson.jsonb("name"), DbJson.jsonb("specialist"), DbJson.jsonb("description")))
                .param("id", id)
                .param("name", json.write(form.name()))
                .param("specialist", json.write(form.specialist()))
                .param("description", json.write(form.description()))
                .param("icon", form.icon())
                .param("tone", form.tone())
                .param("active", form.active())
                .update();
        activity.record(actor, "specialization.created", form.name().en(), form.active() ? "Shown" : "Hidden",
                Level.INFO);
        return find(id);
    }

    /** Replaces the names, description, icon, tone and whether it is shown. The id never changes. */
    @Transactional
    AdminSpecialization update(Actor actor, String id, SpecializationRequest in) {
        jdbc.sql("lock table specializations in share row exclusive mode").update();
        AdminSpecialization current = find(id);
        if (in.version() != null && in.version() != current.version()) {
            throw new ApiException(ErrorCode.CONFLICT);
        }
        Checked form = check(in, id);
        jdbc.sql("""
                        update specializations
                           set name = %s, specialist = %s, description = %s, icon = :icon, tone = :tone,
                               active = :active, version = version + 1
                         where id = :id
                        """.formatted(DbJson.jsonb("name"), DbJson.jsonb("specialist"), DbJson.jsonb("description")))
                .param("id", id)
                .param("name", json.write(form.name()))
                .param("specialist", json.write(form.specialist()))
                .param("description", json.write(form.description()))
                .param("icon", form.icon())
                .param("tone", form.tone())
                .param("active", form.active())
                .update();
        activity.record(actor, "specialization.updated", form.name().en(), form.active() ? "Shown" : "Hidden",
                Level.INFO);
        return find(id);
    }

    private record Checked(L10n name, L10n specialist, L10n description, String icon, String tone, boolean active) {
    }

    private Checked check(SpecializationRequest in, String id) {
        Map<String, String> errors = new LinkedHashMap<>();
        String nameEn = text(errors, "nameEn", in.nameEn(), 60, "Enter the name in English.");
        String nameHi = text(errors, "nameHi", in.nameHi(), 60, "Enter the name in Hindi.");
        String specialistEn = text(errors, "specialistEn", in.specialistEn(), 60, null);
        String specialistHi = text(errors, "specialistHi", in.specialistHi(), 60, null);
        String descEn = text(errors, "descEn", in.descEn(), 280, "Enter a short description in English.");
        String descHi = text(errors, "descHi", in.descHi(), 280, "Enter a short description in Hindi.");
        if (in.icon() == null || !ICONS.contains(in.icon())) {
            errors.put("icon", "Choose one of the icons.");
        }
        if (in.tone() == null || !TONES.contains(in.tone())) {
            errors.put("tone", "Choose " + String.join(", ", TONES) + ".");
        }
        if (nameEn != null && !errors.containsKey("nameEn")) {
            boolean taken = jdbc.sql("""
                            select exists (select 1 from specializations
                                            where lower(name ->> 'en') = lower(:name) and id <> :id)
                            """)
                    .param("name", nameEn).param("id", id == null ? "" : id).query(Boolean.class).single();
            if (taken) {
                errors.put("nameEn", "Another specialization already has this name.");
            }
        }
        if (!errors.isEmpty()) {
            throw ApiException.invalidFields(errors);
        }
        return new Checked(L10n.of(nameEn, nameHi),
                L10n.of(specialistEn == null ? nameEn : specialistEn, specialistHi == null ? nameHi : specialistHi),
                L10n.of(descEn, descHi), in.icon(), in.tone(), !Boolean.FALSE.equals(in.active()));
    }

    /** Trimmed text of at most {@code max} characters; required when {@code missing} is given. */
    private static String text(Map<String, String> errors, String field, String value, int max, String missing) {
        String text = TextInputs.optional(value);
        if (text == null) {
            if (missing != null) {
                errors.put(field, missing);
            }
            return null;
        }
        if (text.codePointCount(0, text.length()) > max) {
            errors.put(field, "Use at most " + max + " characters.");
        }
        return text;
    }

    /** The app's slug: lower case, accents dropped, other characters as dashes, at most 40 long. */
    static String slug(String name) {
        String plain = Normalizer.normalize(name, Normalizer.Form.NFKD).replaceAll("\\p{M}+", "")
                .toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]+", "-")
                .replaceAll("^-+|-+$", "");
        if (plain.length() > MAX_ID) {
            plain = plain.substring(0, MAX_ID).replaceAll("-+$", "");
        }
        return plain.isEmpty() ? "specialization" : plain;
    }

    /** The slug, or the slug with -2, -3 and so on when it is taken. */
    private String freeId(String slug) {
        String id = slug;
        for (int n = 2; exists(id); n++) {
            String suffix = "-" + n;
            id = slug.substring(0, Math.min(slug.length(), MAX_ID - suffix.length())) + suffix;
        }
        return id;
    }

    private boolean exists(String id) {
        return jdbc.sql("select exists (select 1 from specializations where id = :id)").param("id", id)
                .query(Boolean.class).single();
    }

    private AdminSpecialization find(String id) {
        return jdbc.sql(SELECT + " where s.id = :id").param("id", id).query((rs, n) -> row(rs)).optional()
                .orElseThrow(() -> ApiException.notFound("Specialization not found.", "विशेषज्ञता नहीं मिली।"));
    }

    private AdminSpecialization row(ResultSet rs) throws SQLException {
        return new AdminSpecialization(rs.getString("id"), json.read(rs.getString("name"), L10n.class),
                json.read(rs.getString("specialist"), L10n.class), json.read(rs.getString("description"), L10n.class),
                rs.getString("icon"), rs.getString("tone"), json.readList(rs.getString("common_concerns"), L10n.class),
                rs.getBoolean("active"), rs.getInt("sort_order"), rs.getInt("active_doctors"), rs.getInt("doctors"),
                rs.getLong("version"));
    }
}

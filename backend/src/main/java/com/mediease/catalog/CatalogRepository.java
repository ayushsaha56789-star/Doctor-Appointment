package com.mediease.catalog;

import com.mediease.availability.DoctorCalendar;
import com.mediease.availability.DoctorCalendars;
import com.mediease.catalog.CatalogViews.Education;
import com.mediease.catalog.CatalogViews.ExperienceItem;
import com.mediease.catalog.CatalogViews.Hospital;
import com.mediease.catalog.CatalogViews.Portrait;
import com.mediease.catalog.CatalogViews.Specialization;
import com.mediease.common.api.L10n;
import com.mediease.common.db.DbJson;
import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * Specializations, hospitals and doctors. Only active doctors are listed, counted or shown publicly;
 * a doctor's own profile ({@link #anyDoctor}, {@link #updateProfile}) is the one exception.
 */
@Repository
class CatalogRepository {

    private static final TypeReference<List<L10n>> L10N_LIST = new TypeReference<>() {
    };
    private static final TypeReference<List<Education>> EDUCATION = new TypeReference<>() {
    };
    private static final TypeReference<List<ExperienceItem>> EXPERIENCE = new TypeReference<>() {
    };

    private static final String SPECIALIZATIONS = """
            select s.*,
                   (select count(*) from doctors d where d.specialization_id = s.id and d.status = 'active') as doctor_count
              from specializations s
             where s.active
            """;

    private static final String HOSPITALS = """
            select h.*,
                   (select count(*) from doctors d where d.hospital_id = h.id and d.status = 'active') as doctor_count
              from hospitals h
             where true
            """;

    private static final String DOCTORS = """
            select d.*, s.specialist, h.name as hospital_name, h.city, h.area, h.time_zone
              from doctors d
              join hospitals h on h.id = d.hospital_id
              join specializations s on s.id = d.specialization_id
            """;

    /**
     * Everything {@code q} is matched against, lower-cased. Mirrors the prototype's haystack: the
     * doctor, the speciality in both languages, the hospital and its place, expertise, services and
     * the speciality's common concerns.
     */
    private static final String HAYSTACK = """
            cross join lateral (select lower(concat_ws(' ',
                    d.name, d.sub_specialty, s.name ->> 'en', s.name ->> 'hi', s.specialist ->> 'en', s.specialist ->> 'hi',
                    h.name, h.city, h.area, array_to_string(d.expertise, ' '), array_to_string(d.services, ' '),
                    (select string_agg(concat_ws(' ', c ->> 'en', c ->> 'hi'), ' ')
                       from jsonb_array_elements(s.common_concerns) c))) as content) hay
            """;

    /** The fee sorts are by {@link #feeFor}, so they are not here. */
    private static final Map<String, String> ORDER_BY = Map.of(
            "relevance", "d.featured desc, d.rating * log(10.0, d.review_count + 10.0) desc",
            "rating", "d.rating desc, d.review_count desc",
            "experience", "d.experience_years desc",
            // Sorted again by next free slot once the slots are known.
            "availability", "d.featured desc");

    private final JdbcClient jdbc;
    private final JsonMapper jsonMapper;
    private final DbJson json;
    private final DoctorCalendars calendars;

    CatalogRepository(JdbcClient jdbc, JsonMapper jsonMapper, DbJson json, DoctorCalendars calendars) {
        this.jdbc = jdbc;
        this.jsonMapper = jsonMapper;
        this.json = json;
        this.calendars = calendars;
    }

    // ---- Specializations ----------------------------------------------------------------------

    List<Specialization> specializations() {
        return jdbc.sql(SPECIALIZATIONS + " order by s.sort_order, s.id").query((rs, n) -> specialization(rs)).list();
    }

    Optional<Specialization> specialization(String id) {
        return jdbc.sql(SPECIALIZATIONS + " and s.id = :id").param("id", id).query((rs, n) -> specialization(rs)).optional();
    }

    private Specialization specialization(ResultSet rs) throws SQLException {
        return new Specialization(rs.getString("id"), l10n(rs.getString("name")), l10n(rs.getString("specialist")),
                l10n(rs.getString("description")), rs.getString("icon"), rs.getString("tone"),
                jsonMapper.readValue(rs.getString("common_concerns"), L10N_LIST), rs.getInt("doctor_count"));
    }

    // ---- Hospitals ----------------------------------------------------------------------------

    record HospitalFilter(String city, String kind, String specializationId, Boolean emergency, Boolean open24x7,
                          List<String> words) {
    }

    List<Hospital> hospitals(HospitalFilter filter) {
        StringBuilder sql = new StringBuilder(HOSPITALS);
        Map<String, Object> params = new HashMap<>();
        if (filter.city() != null) {
            sql.append(" and lower(h.city) = lower(:city)");
            params.put("city", filter.city());
        }
        if (filter.kind() != null) {
            sql.append(" and h.kind = :kind");
            params.put("kind", filter.kind());
        }
        if (filter.specializationId() != null) {
            sql.append(" and :specialization = any(h.specializations)");
            params.put("specialization", filter.specializationId());
        }
        if (filter.emergency() != null) {
            sql.append(" and h.emergency = :emergency");
            params.put("emergency", filter.emergency());
        }
        if (filter.open24x7() != null) {
            sql.append(" and h.open24x7 = :open");
            params.put("open", filter.open24x7());
        }
        for (int i = 0; i < filter.words().size(); i++) {
            sql.append(" and strpos(lower(concat_ws(' ', h.name, h.address, h.area, h.city, h.state, h.pincode)), :w")
                    .append(i).append(") > 0");
            params.put("w" + i, filter.words().get(i));
        }
        sql.append(" order by h.sort_order, h.id");
        return jdbc.sql(sql.toString()).params(params).query((rs, n) -> hospital(rs)).list();
    }

    Optional<Hospital> hospital(String id) {
        return jdbc.sql(HOSPITALS + " and h.id = :id").param("id", id).query((rs, n) -> hospital(rs)).optional();
    }

    List<String> cities() {
        return jdbc.sql("select distinct city from hospitals order by city").query(String.class).list();
    }

    private Hospital hospital(ResultSet rs) throws SQLException {
        String description = rs.getString("description");
        return new Hospital(rs.getString("id"), rs.getString("name"), rs.getString("kind"), rs.getString("address"),
                rs.getString("area"), rs.getString("city"), rs.getString("state"), rs.getString("pincode"),
                rs.getDouble("lat"), rs.getDouble("lng"), rs.getString("phone"), rs.getBoolean("emergency"),
                rs.getBoolean("open24x7"), rs.getString("timings"), (Integer) rs.getObject("beds"),
                rs.getBigDecimal("rating").doubleValue(), rs.getInt("review_count"), strings(rs.getArray("specializations")),
                strings(rs.getArray("facilities")), nullableInt(rs, "established"),
                description == null ? null : l10n(description), rs.getString("time_zone"), rs.getInt("doctor_count"));
    }

    // ---- Doctors ------------------------------------------------------------------------------

    /** A doctor as stored, with the hospital's place, the speciality's title and the approval status. */
    record DoctorRow(String id, String name, String gender, String specializationId, L10n specialist,
                     String subSpecialty, List<String> qualifications, String registrationNo, int experienceYears,
                     List<String> languages, String hospitalId, String hospitalName, String city, String area, int fee,
                     Integer videoFee, List<String> modes, double rating, int reviewCount, int patientsServed, L10n bio,
                     List<String> expertise, List<String> services, List<Education> education,
                     List<ExperienceItem> experience, List<String> awards, boolean instantBooking,
                     boolean acceptingNewPatients, LocalDate joinedAt, Portrait portrait, boolean featured,
                     DoctorCalendar calendar, String status) {
    }

    /** Active doctors matching the filters (all but availability), in the search's order. */
    List<DoctorRow> search(DoctorSearch search) {
        StringBuilder sql = new StringBuilder(DOCTORS);
        Map<String, Object> params = new HashMap<>();
        if (!search.words().isEmpty()) {
            sql.append(HAYSTACK);
        }
        sql.append(" where d.status = 'active'");
        if (search.specializationId() != null) {
            sql.append(" and d.specialization_id = :specialization");
            params.put("specialization", search.specializationId());
        }
        if (search.city() != null) {
            sql.append(" and lower(h.city) = lower(:city)");
            params.put("city", search.city());
        }
        if (search.hospitalId() != null) {
            sql.append(" and d.hospital_id = :hospital");
            params.put("hospital", search.hospitalId());
        }
        if (search.mode() != null) {
            sql.append(" and :mode = any(d.modes)");
            params.put("mode", search.mode());
        }
        if (search.minExperience() != null) {
            sql.append(" and d.experience_years >= :experience");
            params.put("experience", search.minExperience());
        }
        String fee = feeFor(search.mode());
        if (search.maxFee() != null) {
            sql.append(" and ").append(fee).append(" <= :maxFee");
            params.put("maxFee", search.maxFee());
        }
        if (search.minRating() != null) {
            sql.append(" and d.rating >= :minRating");
            params.put("minRating", search.minRating());
        }
        if (search.gender() != null) {
            sql.append(" and d.gender = :gender");
            params.put("gender", search.gender());
        }
        if (search.language() != null) {
            sql.append(" and exists (select 1 from unnest(d.languages) l where lower(l) = lower(:language))");
            params.put("language", search.language());
        }
        for (int i = 0; i < search.words().size(); i++) {
            sql.append(" and strpos(hay.content, :w").append(i).append(") > 0");
            params.put("w" + i, search.words().get(i));
        }
        String order = switch (search.sort()) {
            case "fee-asc" -> fee + " asc, d.fee asc";
            case "fee-desc" -> fee + " desc, d.fee desc";
            default -> ORDER_BY.get(search.sort());
        };
        sql.append(" order by ").append(order).append(", d.sort_order, d.id");
        return jdbc.sql(sql.toString()).params(params).query((rs, n) -> doctor(rs)).list();
    }

    /**
     * The fee the fee filter and sorts compare, as the app does: the fee for the chosen consultation
     * type (a video fee falls back to the clinic fee), or with none chosen the lowest fee offered.
     */
    private static String feeFor(String mode) {
        String video = "coalesce(d.video_fee, d.fee)";
        if ("in-person".equals(mode)) {
            return "d.fee";
        }
        if ("video".equals(mode)) {
            return video;
        }
        return "(case when 'in-person' = any(d.modes) and 'video' = any(d.modes) then least(d.fee, " + video + ")"
                + " when 'video' = any(d.modes) then " + video + " else d.fee end)";
    }

    /** Featured doctors first, then the best rated. */
    List<DoctorRow> featured(int limit) {
        return jdbc.sql(DOCTORS + " where d.status = 'active' order by d.featured desc, d.rating desc, d.sort_order, d.id limit :limit")
                .param("limit", limit)
                .query((rs, n) -> doctor(rs))
                .list();
    }

    Optional<DoctorRow> doctor(String id) {
        return jdbc.sql(DOCTORS + " where d.status = 'active' and d.id = :id")
                .param("id", id)
                .query((rs, n) -> doctor(rs))
                .optional();
    }

    /** A doctor at any status: only for that doctor's own profile. */
    Optional<DoctorRow> anyDoctor(String id) {
        return jdbc.sql(DOCTORS + " where d.id = :id").param("id", id).query((rs, n) -> doctor(rs)).optional();
    }

    /** A checked profile edit; {@code videoFee} is null when video consultations are not offered. */
    record ProfileEdit(L10n bio, int fee, Integer videoFee, List<String> modes, List<String> languages,
                       List<String> expertise, List<String> services, List<String> awards) {
    }

    /**
     * Saves what a doctor edits on their profile page. {@code version} is left alone: it guards the
     * hours and booking settings, which a profile save does not touch.
     */
    void updateProfile(String id, ProfileEdit edit) {
        jdbc.sql("""
                        update doctors
                           set bio = %s, fee = :fee, video_fee = :videoFee, modes = %s, languages = %s,
                               expertise = %s, services = %s, awards = %s
                         where id = :id""".formatted(DbJson.jsonb("bio"), DbJson.textArray("modes"),
                        DbJson.textArray("languages"), DbJson.textArray("expertise"), DbJson.textArray("services"),
                        DbJson.textArray("awards")))
                .param("id", id)
                .param("bio", json.write(edit.bio()))
                .param("fee", edit.fee())
                .param("videoFee", edit.videoFee(), Types.INTEGER)
                .param("modes", json.write(edit.modes()))
                .param("languages", json.write(edit.languages()))
                .param("expertise", json.write(edit.expertise()))
                .param("services", json.write(edit.services()))
                .param("awards", json.write(edit.awards()))
                .update();
    }

    /** Languages spoken by active doctors, alphabetically. */
    List<String> languages() {
        return jdbc.sql("select distinct unnest(languages) as language from doctors where status = 'active' order by language")
                .query(String.class)
                .list();
    }

    /** The highest fee of an active doctor, clinic or video (0 when there are none). */
    int maxFee() {
        return jdbc.sql("select coalesce(max(greatest(fee, coalesce(video_fee, fee))), 0) from doctors where status = 'active'")
                .query(Integer.class)
                .single();
    }

    private DoctorRow doctor(ResultSet rs) throws SQLException {
        return new DoctorRow(rs.getString("id"), rs.getString("name"), rs.getString("gender"),
                rs.getString("specialization_id"), l10n(rs.getString("specialist")), rs.getString("sub_specialty"),
                strings(rs.getArray("qualifications")), rs.getString("registration_no"), rs.getInt("experience_years"),
                strings(rs.getArray("languages")), rs.getString("hospital_id"), rs.getString("hospital_name"),
                rs.getString("city"), rs.getString("area"), rs.getInt("fee"), (Integer) rs.getObject("video_fee"),
                strings(rs.getArray("modes")), rs.getBigDecimal("rating").doubleValue(), rs.getInt("review_count"),
                rs.getInt("patients_served"), l10n(rs.getString("bio")), strings(rs.getArray("expertise")),
                strings(rs.getArray("services")), jsonMapper.readValue(rs.getString("education"), EDUCATION),
                jsonMapper.readValue(rs.getString("experience"), EXPERIENCE), strings(rs.getArray("awards")),
                rs.getBoolean("instant_booking"), rs.getBoolean("accepting_new_patients"),
                rs.getObject("joined_at", LocalDate.class), jsonMapper.readValue(rs.getString("portrait"), Portrait.class),
                rs.getBoolean("featured"), calendars.read(rs), rs.getString("status"));
    }

    // ---- Helpers ------------------------------------------------------------------------------

    private L10n l10n(String json) {
        return jsonMapper.readValue(json, L10n.class);
    }

    private static List<String> strings(Array array) throws SQLException {
        return array == null ? List.of() : List.of((String[]) array.getArray());
    }

    private static Integer nullableInt(ResultSet rs, String column) throws SQLException {
        int value = rs.getInt(column);
        return rs.wasNull() ? null : value;
    }
}

package com.mediease.assist;

import static com.mediease.assist.Rx.T;

import com.mediease.assist.AssistContext.Facts;
import com.mediease.assist.AssistContext.NextDose;
import com.mediease.assist.AssistContext.Upcoming;
import com.mediease.common.api.L10n;
import com.mediease.common.db.Rows;
import com.mediease.common.time.ClinicTime;
import com.mediease.health.DoseView;
import com.mediease.health.MedicineService;
import com.mediease.patient.PatientRef;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * What MediAssist knows about the signed-in account, read from the database: the same facts the
 * app gathers from its own state. Read-only; nothing here is guessed, and a guest has none.
 */
@Component
class AssistFacts {

    /** At most this many upcoming visits; the reply names the first and lists three more. */
    static final int UPCOMING_LIMIT = 4;

    private static final DateTimeFormatter SHORT_EN = DateTimeFormatter.ofPattern("EEE, d MMM", Locale.forLanguageTag("en-IN"));
    private static final DateTimeFormatter SHORT_HI = DateTimeFormatter.ofPattern("EEE, d MMM", Locale.forLanguageTag("hi-IN"));
    private static final Pattern TITLE = Pattern.compile("^\\s*(dr\\.?|डॉ\\.?)\\s+", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    private final JdbcClient jdbc;
    private final MedicineService medicines;
    private final Clock clock;

    AssistFacts(JdbcClient jdbc, MedicineService medicines, Clock clock) {
        this.jdbc = jdbc;
        this.medicines = medicines;
        this.clock = clock;
    }

    /** The account's role (patient, doctor or admin) and first name. */
    record Who(String role, String firstName) {
    }

    Who who(String userId) {
        return jdbc.sql("select role, name from users where id = :id")
                .param("id", userId)
                .query((rs, n) -> new Who(rs.getString("role"), firstName(rs.getString("name"))))
                .optional()
                .orElse(null);
    }

    @Transactional(readOnly = true)
    Facts of(String userId, String role) {
        Integer unread = jdbc.sql("select count(*) from notifications where user_id = :user and not read")
                .param("user", userId).query(Integer.class).single();
        return switch (role) {
            case AssistContext.PATIENT -> patient(userId, unread);
            case AssistContext.DOCTOR -> doctor(userId, unread);
            case AssistContext.ADMIN -> new Facts(null, null, unread, null, null,
                    jdbc.sql("select count(*) from doctors where status = 'pending'").query(Integer.class).single());
            default -> Facts.NONE;
        };
    }

    private Facts patient(String userId, Integer unread) {
        PatientRef me = jdbc.sql("select id, user_id, name from patients where user_id = :user")
                .param("user", userId)
                .query((rs, n) -> new PatientRef(rs.getString("id"), rs.getString("user_id"), rs.getString("name")))
                .optional().orElse(null);
        if (me == null) {
            return new Facts(null, null, unread, null, null, null);
        }
        // Pending or confirmed and not over yet, soonest first: what the app lists as upcoming.
        List<Upcoming> upcoming = jdbc.sql("""
                        select a.id, d.name as doctor_name, s.name->>'en' as spec_en, s.name->>'hi' as spec_hi,
                               a.date, a.time, a.mode, a.status,
                               (cast(:now as timestamptz) at time zone h.time_zone)::date as local_today
                          from appointments a
                          join doctors d on d.id = a.doctor_id
                          join specializations s on s.id = d.specialization_id
                          join hospitals h on h.id = a.hospital_id
                         where a.patient_id = :patient
                           and a.status in ('pending', 'confirmed') and a.ends_at > :now
                         order by a.starts_at, a.id
                         limit :limit
                        """)
                .param("patient", me.id())
                .param("now", Timestamp.from(clock.instant()))
                .param("limit", UPCOMING_LIMIT)
                .query((rs, n) -> {
                    LocalDate date = Rows.date(rs, "date");
                    LocalDate today = Rows.date(rs, "local_today");
                    return new Upcoming(rs.getString("id"), rs.getString("doctor_name"),
                            T(rs.getString("spec_en"), rs.getString("spec_hi")), dateLabel(date, today),
                            timeLabel(Rows.time(rs, "time")), rs.getString("mode"), rs.getString("status"));
                })
                .list();
        // The account holder's own next dose today; family members' doses are theirs.
        NextDose nextDose = medicines.doses(me, ClinicTime.today(clock, ClinicTime.INDIA), "self").stream()
                .filter(d -> "upcoming".equals(d.status()))
                .findFirst()
                .map(AssistFacts::nextDose)
                .orElse(null);
        return new Facts(upcoming, nextDose, unread, null, null, null);
    }

    private Facts doctor(String userId, Integer unread) {
        String doctorId = jdbc.sql("select id from doctors where user_id = :user")
                .param("user", userId).query(String.class).optional().orElse(null);
        if (doctorId == null) {
            return new Facts(null, null, unread, null, null, null);
        }
        // Today in the hospital's zone; a declined or cancelled visit is not on today's list.
        Integer today = jdbc.sql("""
                        select count(*) from appointments a join hospitals h on h.id = a.hospital_id
                         where a.doctor_id = :doctor
                           and a.date = (cast(:now as timestamptz) at time zone h.time_zone)::date
                           and a.status not in ('rejected', 'cancelled')
                        """)
                .param("doctor", doctorId)
                .param("now", Timestamp.from(clock.instant()))
                .query(Integer.class).single();
        Integer pending = jdbc.sql("select count(*) from appointments where doctor_id = :doctor and status = 'pending'")
                .param("doctor", doctorId).query(Integer.class).single();
        return new Facts(null, null, unread, today, pending, null);
    }

    private static NextDose nextDose(DoseView dose) {
        return new NextDose(dose.medicine(), timeLabel(LocalTime.parse(dose.time())));
    }

    /** "Kavya" from "Kavya Sharma", "Arjun" from "Dr. Arjun Mehta" (the assistant adds "Dr." itself). */
    static String firstName(String name) {
        if (name == null) {
            return null;
        }
        String rest = TITLE.matcher(name).replaceFirst("").strip();
        String first = rest.isEmpty() ? "" : rest.split("\\s+")[0];
        return first.isEmpty() ? null : first;
    }

    /** Today, Tomorrow or Yesterday, else "Fri, 18 Dec"; the app's relative date. */
    static L10n dateLabel(LocalDate date, LocalDate today) {
        long days = ChronoUnit.DAYS.between(today, date);
        if (days == 0) {
            return T("Today", "आज");
        }
        if (days == 1) {
            return T("Tomorrow", "कल");
        }
        if (days == -1) {
            return T("Yesterday", "कल");
        }
        return T(date.format(SHORT_EN), date.format(SHORT_HI));
    }

    /** "10:30 AM"; in Hindi the time of day instead of AM/PM: "सुबह 10:30", "दोपहर 2:00". */
    static L10n timeLabel(LocalTime time) {
        int h = time.getHour();
        int hour12 = h % 12 == 0 ? 12 : h % 12;
        String mm = String.format(Locale.ROOT, "%02d", time.getMinute());
        String part = h >= 4 && h < 12 ? "सुबह" : h >= 12 && h < 16 ? "दोपहर" : h >= 16 && h < 20 ? "शाम" : "रात";
        return T(hour12 + ":" + mm + " " + (h < 12 ? "AM" : "PM"), part + " " + hour12 + ":" + mm);
    }
}

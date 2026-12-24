package com.mediease.admin;

import com.mediease.common.api.L10n;
import com.mediease.common.db.DbJson;
import com.mediease.common.db.Rows;
import com.mediease.common.time.ClinicTime;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The admin dashboard's figures, straight from the tables. Days and weeks are India dates. */
@Service
class StatsService {

    static final int DAYS = 30;
    static final int REVENUE_WEEKS = 8;
    static final int SIGNUP_WEEKS = 12;
    static final int RECENT_ACTIVITY = 7;

    /** The week (Monday) of a timestamp column, in India. */
    private static final String WEEK = "cast(date_trunc('week', %s at time zone 'Asia/Kolkata') as date)";

    private final JdbcClient jdbc;
    private final DbJson json;
    private final ActivityQueries activity;
    private final Clock clock;

    StatsService(JdbcClient jdbc, DbJson json, ActivityQueries activity, Clock clock) {
        this.jdbc = jdbc;
        this.json = json;
        this.activity = activity;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    AdminStats stats() {
        LocalDate today = ClinicTime.today(clock, ClinicTime.INDIA);
        LocalDate week = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        return new AdminStats(totals(), days(today), bySpecialization(), revenue(week), signups(week),
                pendingDoctors(), activity.list(new Where(), RECENT_ACTIVITY, 0));
    }

    private AdminStats.Totals totals() {
        return jdbc.sql("""
                        select (select count(*) from patients) as patients,
                               (select count(*) from doctors where status = 'active') as doctors,
                               (select count(*) from doctors where status = 'pending') as pending_doctors,
                               a.appointments, a.pending, a.completed, a.cancelled, p.revenue, p.platform_fees
                          from (select count(*) as appointments,
                                       count(*) filter (where status = 'pending') as pending,
                                       count(*) filter (where status = 'completed') as completed,
                                       count(*) filter (where status = 'cancelled') as cancelled
                                  from appointments) a,
                               (select coalesce(sum(case status when 'success' then amount
                                                                when 'refunded' then amount - coalesce(refund_amount, amount)
                                                                else 0 end), 0) as revenue,
                                       coalesce(sum(platform_fee) filter (where status = 'success'), 0) as platform_fees
                                  from payments) p
                        """)
                .query((rs, n) -> {
                    int all = rs.getInt("appointments");
                    int completed = rs.getInt("completed");
                    int cancelled = rs.getInt("cancelled");
                    return new AdminStats.Totals(rs.getInt("patients"), rs.getInt("doctors"),
                            rs.getInt("pending_doctors"), all, rs.getInt("pending"), completed, cancelled,
                            percent(completed, all), percent(cancelled, all), rs.getLong("revenue"),
                            rs.getLong("platform_fees"));
                })
                .single();
    }

    static double percent(int part, int whole) {
        return whole == 0 ? 0 : Math.round(part * 1000.0 / whole) / 10.0;
    }

    private List<AdminStats.Day> days(LocalDate today) {
        LocalDate from = today.minusDays(DAYS - 1L);
        Map<LocalDate, int[]> counts = new HashMap<>();
        jdbc.sql("""
                        select date, count(*) as all_visits, count(*) filter (where status = 'completed') as completed
                          from appointments where date between :from and :to group by date
                        """)
                .param("from", from).param("to", today)
                .query((rs, n) -> counts.put(Rows.date(rs, "date"), new int[] {rs.getInt("all_visits"), rs.getInt("completed")}))
                .list();
        List<AdminStats.Day> days = new ArrayList<>(DAYS);
        for (LocalDate d = from; !d.isAfter(today); d = d.plusDays(1)) {
            int[] c = counts.getOrDefault(d, new int[2]);
            days.add(new AdminStats.Day(d, c[0], c[1]));
        }
        return days;
    }

    private List<AdminStats.Specialization> bySpecialization() {
        return jdbc.sql("""
                        select s.id, s.name, count(*) as appointments
                          from appointments a
                          join doctors d on d.id = a.doctor_id
                          join specializations s on s.id = d.specialization_id
                         group by s.id, s.name
                         order by appointments desc, s.id
                        """)
                .query((rs, n) -> new AdminStats.Specialization(rs.getString("id"),
                        json.read(rs.getString("name"), L10n.class), rs.getInt("appointments")))
                .list();
    }

    private List<AdminStats.WeekAmount> revenue(LocalDate currentWeek) {
        LocalDate first = currentWeek.minusWeeks(REVENUE_WEEKS - 1L);
        Map<LocalDate, Long> byWeek = new HashMap<>();
        jdbc.sql("select " + WEEK.formatted("created_at") + """
                         as week,
                               sum(case status when 'success' then amount
                                               when 'refunded' then amount - coalesce(refund_amount, amount)
                                               else 0 end) as net
                          from payments where created_at >= :since group by week
                        """)
                .param("since", since(first))
                .query((rs, n) -> byWeek.put(Rows.date(rs, "week"), rs.getLong("net")))
                .list();
        List<AdminStats.WeekAmount> weeks = new ArrayList<>(REVENUE_WEEKS);
        for (int i = 0; i < REVENUE_WEEKS; i++) {
            LocalDate w = first.plusWeeks(i);
            weeks.add(new AdminStats.WeekAmount(w, byWeek.getOrDefault(w, 0L)));
        }
        return weeks;
    }

    private List<AdminStats.WeekSignups> signups(LocalDate currentWeek) {
        LocalDate first = currentWeek.minusWeeks(SIGNUP_WEEKS - 1L);
        Map<LocalDate, int[]> byWeek = new HashMap<>();
        jdbc.sql("select " + WEEK.formatted("created_at") + """
                         as week,
                               count(*) filter (where role = 'patient') as patients,
                               count(*) filter (where role = 'doctor') as doctors
                          from users where created_at >= :since and role <> 'admin' group by week
                        """)
                .param("since", since(first))
                .query((rs, n) -> byWeek.put(Rows.date(rs, "week"), new int[] {rs.getInt("patients"), rs.getInt("doctors")}))
                .list();
        List<AdminStats.WeekSignups> weeks = new ArrayList<>(SIGNUP_WEEKS);
        for (int i = 0; i < SIGNUP_WEEKS; i++) {
            LocalDate w = first.plusWeeks(i);
            int[] c = byWeek.getOrDefault(w, new int[2]);
            weeks.add(new AdminStats.WeekSignups(w, c[0], c[1]));
        }
        return weeks;
    }

    private List<AdminStats.PendingDoctor> pendingDoctors() {
        return jdbc.sql("""
                        select d.id, d.name, d.gender, d.specialization_id, s.name as specialization,
                               h.name as hospital, h.city, d.qualifications, d.registration_no, d.experience_years,
                               d.joined_at, d.portrait
                          from doctors d
                          join specializations s on s.id = d.specialization_id
                          join hospitals h on h.id = d.hospital_id
                         where d.status = 'pending'
                         order by d.joined_at, d.id
                        """)
                .query((rs, n) -> new AdminStats.PendingDoctor(rs.getString("id"), rs.getString("name"),
                        rs.getString("gender"), rs.getString("specialization_id"),
                        json.read(rs.getString("specialization"), L10n.class), rs.getString("hospital"),
                        rs.getString("city"), DbJson.strings(rs, "qualifications"), rs.getString("registration_no"),
                        rs.getInt("experience_years"), Rows.date(rs, "joined_at"),
                        json.read(rs.getString("portrait"), DoctorPortrait.class)))
                .list();
    }

    private static Timestamp since(LocalDate day) {
        return Timestamp.from(day.atStartOfDay(ClinicTime.INDIA).toInstant());
    }
}

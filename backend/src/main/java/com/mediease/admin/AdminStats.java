package com.mediease.admin;

import com.mediease.common.api.L10n;
import java.time.LocalDate;
import java.util.List;

/**
 * The admin dashboard, worked out as the prototype's {@code UserService.stats} and dashboard do.
 * Amounts are whole rupees; every payment is simulated.
 *
 * @param days             the last 30 days of visits, oldest first, ending today (India)
 * @param bySpecialization every appointment, by the doctor's specialization, most first
 * @param revenueByWeek    net simulated revenue for the last 8 weeks (Monday starts), oldest first
 * @param signupsByWeek    new patient and doctor accounts for the last 12 weeks, oldest first
 * @param pendingDoctors   doctors waiting for approval, longest waiting first
 * @param recentActivity   the 7 newest activity log entries
 */
public record AdminStats(Totals totals, List<Day> days, List<Specialization> bySpecialization,
                         List<WeekAmount> revenueByWeek, List<WeekSignups> signupsByWeek,
                         List<PendingDoctor> pendingDoctors, List<AdminActivity> recentActivity) {

    /**
     * The stat cards.
     *
     * @param doctors        active doctors
     * @param pending        appointments waiting for the doctor
     * @param cancelled      appointments with status {@code cancelled} (declined requests are not counted)
     * @param completedRate  completed as a percentage of all appointments, to one decimal
     * @param revenue        successful payments, less what was refunded
     * @param platformFees   platform fees of successful payments
     */
    public record Totals(int patients, int doctors, int pendingDoctors, int appointments, int pending, int completed,
                         int cancelled, double completedRate, double cancelledRate, long revenue, long platformFees) {
    }

    public record Day(LocalDate date, int all, int completed) {
    }

    public record Specialization(String id, L10n name, int appointments) {
    }

    public record WeekAmount(LocalDate weekStart, long amount) {
    }

    public record WeekSignups(LocalDate weekStart, int patients, int doctors) {
    }

    /** @param portrait the inputs for the doctor's illustrated portrait */
    public record PendingDoctor(String id, String name, String gender, String specializationId, L10n specialization,
                                String hospitalName, String hospitalCity, List<String> qualifications,
                                String registrationNo, int experienceYears, LocalDate joinedAt,
                                DoctorPortrait portrait) {
    }
}

package com.mediease.assist;

import com.mediease.common.api.L10n;
import com.mediease.demo.DemoStatus;
import java.util.List;

/**
 * What a reply may depend on, the app's {@code AssistantContext}.
 *
 * @param lang         en or hi; a message with Devanagari is answered in Hindi
 * @param role         guest, patient, doctor or admin
 * @param userName     the first name, without a title (the assistant adds "Dr."), or null
 * @param facts        what the server knows about the account, never guessed
 * @param demoAccounts the seeded demo sign-ins (emails only), empty when the database has no demo data
 */
record AssistContext(String lang, String role, String userName, Facts facts, List<DemoStatus.Account> demoAccounts) {

    static final String GUEST = "guest";
    static final String PATIENT = "patient";
    static final String DOCTOR = "doctor";
    static final String ADMIN = "admin";

    AssistContext {
        facts = facts == null ? Facts.NONE : facts;
        demoAccounts = demoAccounts == null ? List.of() : List.copyOf(demoAccounts);
    }

    AssistContext withLang(String newLang) {
        return new AssistContext(newLang, role, userName, facts, demoAccounts);
    }

    boolean is(String value) {
        return role.equals(value);
    }

    /**
     * Facts for personal replies. A null field means unknown, so the assistant must not claim
     * there are none; an empty list means none. Labels are in both languages.
     *
     * @param upcoming         the patient's next visits, soonest first, at most 4
     * @param nextDose         the patient's next medicine dose today
     * @param unread           unread notifications
     * @param today            the doctor's visits today
     * @param pendingRequests  the doctor's booking requests waiting for an answer
     * @param pendingApprovals doctor profiles waiting for an admin's approval
     */
    record Facts(List<Upcoming> upcoming, NextDose nextDose, Integer unread, Integer today, Integer pendingRequests,
                 Integer pendingApprovals) {

        static final Facts NONE = new Facts(null, null, null, null, null, null);
    }

    /** An upcoming visit, labels ready to show ("Tomorrow", "10:30 AM"). */
    record Upcoming(String id, String doctorName, L10n specialization, L10n dateLabel, L10n timeLabel, String mode,
                    String status) {
    }

    record NextDose(String medicine, L10n timeLabel) {
    }
}

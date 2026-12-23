package com.mediease.assist;

import static com.mediease.assist.Rx.T;

import com.mediease.assist.Draft.ActionDraft;
import com.mediease.common.api.L10n;

/**
 * The app routes the assistant may link to, the app's {@code ASSISTANT_ROUTES}, and the buttons
 * most replies share. Doctor search accepts {@code ?specialization=<id>&mode=video&q=<text>}.
 */
final class Routes {

    static final String HOME = "/";
    static final String DOCTORS = "/doctors";
    static final String SPECIALIZATIONS = "/specializations";
    static final String HOSPITALS = "/hospitals";
    static final String HELP = "/help";
    static final String LOGIN = "/login";
    static final String REGISTER = "/register";

    static final class Patient {
        static final String DASHBOARD = "/patient/dashboard";
        static final String DOCTORS = "/patient/doctors";
        static final String APPOINTMENTS = "/patient/appointments";
        static final String PAYMENTS = "/patient/payments";
        static final String FAMILY = "/patient/family";
        static final String PROFILE = "/patient/profile";
        static final String RECORDS = "/patient/records";
        static final String REMINDERS = "/patient/reminders";
        static final String NOTIFICATIONS = "/patient/notifications";
        static final String REVIEWS = "/patient/reviews";
        static final String CONSULTATIONS = "/patient/consultations";
        static final String HOSPITALS = "/patient/hospitals";
        static final String SETTINGS = "/patient/settings";
        static final String HELP = "/patient/help";

        private Patient() {
        }
    }

    static final class Doctor {
        static final String DASHBOARD = "/doctor/dashboard";
        static final String APPOINTMENTS = "/doctor/appointments";
        static final String REQUESTS = "/doctor/requests";
        static final String AVAILABILITY = "/doctor/availability";
        static final String PATIENTS = "/doctor/patients";
        static final String PRESCRIPTIONS = "/doctor/prescriptions";
        static final String FOLLOW_UPS = "/doctor/follow-ups";
        static final String REVIEWS = "/doctor/reviews";
        static final String PROFILE = "/doctor/profile";
        static final String SETTINGS = "/doctor/settings";

        private Doctor() {
        }
    }

    static final class Admin {
        static final String DASHBOARD = "/admin/dashboard";
        static final String DOCTORS = "/admin/doctors";
        static final String ADD_DOCTOR = "/admin/doctors/new";
        static final String PATIENTS = "/admin/patients";
        static final String APPOINTMENTS = "/admin/appointments";
        static final String SPECIALIZATIONS = "/admin/specializations";
        static final String REPORTS = "/admin/reports";
        static final String ACTIVITY = "/admin/activity";
        static final String USERS = "/admin/users";
        static final String SETTINGS = "/admin/settings";

        private Admin() {
        }
    }

    /** Real, free public helplines in India. */
    static final String EMERGENCY = "112";
    static final String AMBULANCE = "108";
    /** Tele-MANAS, the national mental-health helpline. */
    static final String MENTAL_HEALTH = "14416";

    private Routes() {
    }

    /** Doctor search for the role; patients get their own shell, everyone else the public list. */
    static String doctorsRoute(String role, String query) {
        String base = AssistContext.PATIENT.equals(role) ? Patient.DOCTORS : DOCTORS;
        return query.isEmpty() ? base : base + "?" + query;
    }

    static String doctorsRoute(String role) {
        return doctorsRoute(role, "");
    }

    static String hospitalsRoute(String role) {
        return AssistContext.PATIENT.equals(role) ? Patient.HOSPITALS : HOSPITALS;
    }

    static String helpRoute(String role) {
        return AssistContext.PATIENT.equals(role) ? Patient.HELP : HELP;
    }

    /** The role's settings page; a guest has none. */
    static String settingsRoute(String role) {
        return switch (role) {
            case AssistContext.PATIENT -> Patient.SETTINGS;
            case AssistContext.DOCTOR -> Doctor.SETTINGS;
            case AssistContext.ADMIN -> Admin.SETTINGS;
            default -> null;
        };
    }

    // Common buttons, the app's A.

    static ActionDraft call112() {
        return new ActionDraft(T("Call 112 (Emergency)", "112 पर कॉल करें (आपातकाल)"), "siren", "call", same(EMERGENCY), "danger");
    }

    static ActionDraft call108() {
        return new ActionDraft(T("Call 108 (Ambulance)", "108 पर कॉल करें (एम्बुलेंस)"), "ambulance", "call", same(AMBULANCE), null);
    }

    static ActionDraft hospitals(String role) {
        return go(T("Find hospitals", "अस्पताल देखें"), "hospital", hospitalsRoute(role));
    }

    static ActionDraft findDoctor(String role, String query, L10n label) {
        return new ActionDraft(label, "search", "navigate", same(doctorsRoute(role, query)), "primary");
    }

    static ActionDraft findDoctor(String role, String query) {
        return findDoctor(role, query, T("Find a doctor", "डॉक्टर खोजें"));
    }

    static ActionDraft findDoctor(String role) {
        return findDoctor(role, "");
    }

    static ActionDraft login() {
        return go(T("Log in", "लॉग इन करें"), "user-round", LOGIN, "primary");
    }

    static ActionDraft register() {
        return go(T("Create an account", "खाता बनाएँ"), "user-plus", REGISTER);
    }

    static ActionDraft help(String role) {
        return go(T("Help center", "सहायता केंद्र"), "circle-help", helpRoute(role));
    }

    static ActionDraft tour() {
        return new ActionDraft(T("Take the tour", "टूर शुरू करें"), "route", "tour", same("main"), null);
    }

    static ActionDraft go(L10n label, String icon, String route, String tone) {
        return new ActionDraft(label, icon, "navigate", same(route), tone);
    }

    static ActionDraft go(L10n label, String icon, String route) {
        return go(label, icon, route, null);
    }

    /** A button that sends a message as if typed: the label itself unless a prompt is given. */
    static ActionDraft ask(L10n label, String icon, L10n prompt, String tone) {
        return new ActionDraft(label, icon, "prompt", prompt, tone);
    }

    static ActionDraft ask(L10n label, String icon, L10n prompt) {
        return ask(label, icon, prompt, null);
    }

    static ActionDraft ask(L10n label, String icon) {
        return ask(label, icon, label, null);
    }

    private static L10n same(String value) {
        return new L10n(value, value);
    }
}

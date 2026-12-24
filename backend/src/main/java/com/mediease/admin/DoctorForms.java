package com.mediease.admin;

import com.mediease.availability.TimeRange;
import com.mediease.common.api.L10n;
import com.mediease.common.text.TextInputs;
import com.mediease.schedule.ScheduleService;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/** The checks of the app's add and edit doctor form, with its messages. */
final class DoctorForms {

    static final List<String> GENDERS = List.of("female", "male", "other");
    static final List<String> MODES = List.of("in-person", "video");
    static final List<String> HAIRS = List.of("short", "side-part", "buzz", "bald", "curly", "long", "bun", "bob",
            "ponytail", "turban", "hijab");
    static final List<String> HAIR_COLORS = List.of("black", "dark-brown", "brown", "grey", "white");
    static final List<String> FACIAL_HAIR = List.of("none", "stubble", "beard", "moustache");
    static final List<String> BACKGROUNDS = List.of("teal", "blue", "green", "amber", "purple", "pink", "navy");

    static final int MAX_LIST = 20;
    static final int MAX_LABEL = 80;

    private static final Pattern REGISTRATION = Pattern.compile("[A-Za-z0-9][A-Za-z0-9-]{5,29}");
    private static final Pattern DR = Pattern.compile("^dr\\.?\\s*", Pattern.CASE_INSENSITIVE);
    private static final Pattern EMAIL = Pattern.compile("[^@\\s]+@[^@\\s]+\\.[^@\\s]+");
    private static final Pattern MOBILE = Pattern.compile(TextInputs.MOBILE_PATTERN);

    private DoctorForms() {
    }

    /** A form that passed the checks, ready to store. */
    record Checked(String name, String gender, String specializationId, String hospitalId, String subSpecialty,
                   List<String> qualifications, String registrationNo, int experienceYears, List<String> languages,
                   int fee, Integer videoFee, List<String> modes, L10n bio, List<String> expertise,
                   List<String> services, Map<String, List<TimeRange>> schedule, int slotMinutes,
                   boolean instantBooking, boolean acceptingNewPatients, boolean featured, DoctorPortrait portrait) {
    }

    /**
     * Checks the form, putting each problem in {@code errors}. Returns the values to store, or null
     * when there was a problem.
     */
    static Checked check(DoctorForm f, Map<String, String> errors) {
        if (f == null) {
            errors.put("doctor", "Fill in the doctor's profile.");
            return null;
        }
        String rawName = TextInputs.optional(f.name());
        String name = null;
        if (rawName == null) {
            errors.put("name", "Enter the doctor's name.");
        } else {
            String spaced = rawName.replaceAll("\\s+", " ");
            int length = spaced.codePointCount(0, spaced.length());
            if (length < 5 || length > 60) {
                errors.put("name", "Use 5 to 60 characters for the name.");
            } else {
                name = "Dr. " + DR.matcher(spaced).replaceFirst("");
            }
        }
        String gender = TextInputs.trim(f.gender());
        if (gender == null || !GENDERS.contains(gender)) {
            errors.put("gender", "Choose female, male or other.");
        }
        String specializationId = TextInputs.optional(f.specializationId());
        if (specializationId == null) {
            errors.put("specializationId", "Choose a specialization.");
        }
        String hospitalId = TextInputs.optional(f.hospitalId());
        if (hospitalId == null) {
            errors.put("hospitalId", "Choose a hospital or clinic.");
        }
        String subSpecialty = TextInputs.optional(f.subSpecialty());
        if (subSpecialty != null && subSpecialty.codePointCount(0, subSpecialty.length()) > 60) {
            errors.put("subSpecialty", "Use at most 60 characters.");
        }
        List<String> qualifications = TextInputs.labels(f.qualifications());
        if (qualifications.isEmpty()) {
            errors.put("qualifications", "Enter the doctor's qualifications.");
        } else if (String.join(", ", qualifications).length() > 120) {
            errors.put("qualifications", "Use at most 120 characters for the qualifications.");
        }
        String registrationNo = TextInputs.optional(f.registrationNo());
        if (registrationNo == null) {
            errors.put("registrationNo", "Enter the registration number.");
        } else if (!REGISTRATION.matcher(registrationNo).matches()) {
            errors.put("registrationNo", "Use 6 to 30 letters, digits or dashes.");
        }
        Integer experience = f.experienceYears();
        if (experience == null || experience < 0 || experience > 60) {
            errors.put("experienceYears", "Enter 0 to 60 years.");
        }
        List<String> languages = labels("languages", f.languages(), errors);
        if (languages.isEmpty()) {
            errors.putIfAbsent("languages", "Choose at least one language.");
        }
        Integer fee = f.fee();
        if (fee == null || fee < 100 || fee > 10000) {
            errors.put("fee", "Enter a fee from ₹100 to ₹10,000.");
        }
        List<String> modes = MODES.stream().filter(m -> f.modes() != null && f.modes().contains(m)).toList();
        if (modes.isEmpty() || f.modes().stream().anyMatch(m -> !MODES.contains(m))) {
            errors.put("modes", "Choose in-person, video or both.");
        }
        Integer videoFee = f.videoFee();
        if (videoFee != null && (videoFee < 100 || videoFee > 10000)) {
            errors.put("videoFee", "Enter a fee from ₹100 to ₹10,000.");
        }
        String bioEn = TextInputs.optional(f.bioEn());
        if (bioEn == null) {
            errors.put("bioEn", "Enter a short bio.");
        } else {
            int length = bioEn.codePointCount(0, bioEn.length());
            if (length < 30 || length > 800) {
                errors.put("bioEn", "Use 30 to 800 characters for the bio.");
            }
        }
        String bioHi = TextInputs.optional(f.bioHi());
        if (bioHi != null && bioHi.codePointCount(0, bioHi.length()) > 800) {
            errors.put("bioHi", "Use at most 800 characters.");
        }
        List<String> expertise = labels("expertise", f.expertise(), errors);
        List<String> services = labels("services", f.services(), errors);
        Integer slot = f.slotMinutes();
        if (slot == null || !ScheduleService.SLOT_MINUTES.contains(slot)) {
            errors.put("slotMinutes", "Choose 15, 20 or 30 minutes.");
        }
        Map<String, List<TimeRange>> schedule = Map.of();
        if (f.schedule() == null) {
            errors.put("schedule", "Choose at least one working day.");
        } else {
            int before = errors.size();
            schedule = ScheduleService.weeklyHours(f.schedule(),
                    slot != null && ScheduleService.SLOT_MINUTES.contains(slot) ? slot : 15, errors);
            if (schedule.isEmpty() && errors.size() == before) {
                errors.put("schedule", "Choose at least one working day.");
            }
        }
        DoctorPortrait portrait = portrait(f.portrait(), errors);
        if (!errors.isEmpty()) {
            return null;
        }
        boolean video = modes.contains("video");
        return new Checked(name, gender, specializationId, hospitalId, subSpecialty, qualifications,
                registrationNo.toUpperCase(Locale.ROOT), experience, languages, fee,
                video ? (videoFee == null ? fee : videoFee) : null, modes,
                L10n.of(bioEn, bioHi == null ? bioEn : bioHi), expertise, services, schedule, slot,
                Boolean.TRUE.equals(f.instantBooking()), !Boolean.FALSE.equals(f.acceptingNewPatients()),
                Boolean.TRUE.equals(f.featured()), portrait);
    }

    /** The new doctor's sign-in email, lower-cased, or null with a problem in {@code errors}. */
    static String email(String value, Map<String, String> errors) {
        String email = TextInputs.email(value);
        if (email == null || email.isEmpty()) {
            errors.put("email", "Enter the doctor's email address.");
            return null;
        }
        if (email.length() > 80) {
            errors.put("email", "Use at most 80 characters.");
            return null;
        }
        if (!EMAIL.matcher(email).matches()) {
            errors.put("email", "Enter a valid email address.");
            return null;
        }
        return email;
    }

    /** An optional mobile number as "+91 XXXXX XXXXX", or null. */
    static String phone(String value, Map<String, String> errors) {
        String phone = TextInputs.mobile(value);
        if (phone != null && !MOBILE.matcher(phone).matches()) {
            errors.put("phone", TextInputs.MOBILE_MESSAGE);
        }
        return phone;
    }

    private static List<String> labels(String field, List<String> values, Map<String, String> errors) {
        List<String> out = TextInputs.labels(values);
        if (out.size() > MAX_LIST || out.stream().anyMatch(v -> v.codePointCount(0, v.length()) > MAX_LABEL)) {
            errors.put(field, "Use at most " + MAX_LIST + " entries of up to " + MAX_LABEL + " characters.");
        }
        return out;
    }

    private static DoctorPortrait portrait(DoctorPortrait p, Map<String, String> errors) {
        if (p == null) {
            errors.put("portrait", "Set up the portrait.");
            return null;
        }
        if (p.skin() == null || p.skin() < 1 || p.skin() > 6) {
            errors.put("portrait.skin", "Choose a skin tone from 1 to 6.");
        }
        oneOf("portrait.hair", p.hair(), HAIRS, errors);
        oneOf("portrait.hairColor", p.hairColor(), HAIR_COLORS, errors);
        oneOf("portrait.facialHair", p.facialHair(), FACIAL_HAIR, errors);
        oneOf("portrait.bg", p.bg(), BACKGROUNDS, errors);
        return new DoctorPortrait(p.skin(), p.hair(), p.hairColor(), p.facialHair(), Boolean.TRUE.equals(p.glasses()),
                Boolean.TRUE.equals(p.bindi()), p.bg());
    }

    private static void oneOf(String field, String value, List<String> allowed, Map<String, String> errors) {
        if (value == null || !allowed.contains(value)) {
            errors.put(field, "Choose " + String.join(", ", allowed) + ".");
        }
    }
}

package com.mediease.clinical;

import com.mediease.activity.ActivityLog;
import com.mediease.common.api.L10n;
import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import com.mediease.common.id.Ids;
import com.mediease.common.time.ClinicTime;
import com.mediease.doctor.DoctorRef;
import com.mediease.health.AppointmentReminders;
import com.mediease.notification.Notifications;
import com.mediease.notification.Notifications.Type;
import com.mediease.records.GeneratedRecords;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The doctor's side of a visit, following the app's rules: notes, the prescription and the
 * suggested follow-up. They can be written once the visit is confirmed, and after it is completed.
 * Each save locks the visit, so two saves of the same visit happen one after the other.
 */
@Service
public class ConsultationService {

    /** How far ahead a follow-up can be suggested. */
    static final int FOLLOW_UP_MAX_DAYS = 365;

    private static final DateTimeFormatter DATE_EN = DateTimeFormatter.ofPattern("d MMM yyyy", Locale.forLanguageTag("en-IN"));
    private static final DateTimeFormatter DATE_HI = DateTimeFormatter.ofPattern("d MMM yyyy", Locale.forLanguageTag("hi-IN"));

    private final ClinicalRepository repo;
    private final GeneratedRecords records;
    private final AppointmentReminders reminders;
    private final Notifications notifications;
    private final ActivityLog activity;
    private final Clock clock;

    ConsultationService(ClinicalRepository repo, GeneratedRecords records, AppointmentReminders reminders,
                        Notifications notifications, ActivityLog activity, Clock clock) {
        this.repo = repo;
        this.records = records;
        this.reminders = reminders;
        this.notifications = notifications;
        this.activity = activity;
        this.clock = clock;
    }

    /** One of the doctor's visits with its notes (private note included) and prescription. */
    @Transactional(readOnly = true)
    public ConsultationView get(DoctorRef me, String appointmentId) {
        return view(repo.doctorVisit(me.id(), appointmentId, false).orElseThrow(ConsultationService::notFound));
    }

    /** Writes the visit's notes, or replaces them. Notes are not logged: they are the patient's health data. */
    @Transactional
    public ConsultationView saveNote(DoctorRef me, String appointmentId, NoteRequest in) {
        Visit visit = lockWritable(me, appointmentId);
        if (repo.note(visit.id()).isEmpty()) {
            repo.insertNote(Ids.newId("cn"), visit, in, clock.instant());
        } else if (!repo.updateNote(visit.id(), in)) {
            throw new ApiException(ErrorCode.CONFLICT);
        }
        return view(visit);
    }

    /**
     * Writes the visit's prescription, or replaces it. The first save dates it today, adds it to the
     * visit's timeline, files it in the patient's records (shared with this doctor) and tells the
     * patient. A new follow-up date is suggested to the patient as well; leaving it out keeps the
     * visit's follow-up as it is.
     */
    @Transactional
    public ConsultationView savePrescription(DoctorRef me, String appointmentId, PrescriptionRequest in) {
        Visit visit = lockWritable(me, appointmentId);
        requireContent(in);
        LocalDate today = today();
        Optional<PrescriptionView> existing = repo.prescription(visit.id());
        LocalDate followUp = in.followUpDate();
        boolean newFollowUp = followUp != null && !followUp.equals(visit.followUpDate())
                && !followUp.equals(existing.map(PrescriptionView::followUpDate).orElse(null));
        if (newFollowUp) {
            requireFollowUpDate(followUp, today, "followUpDate");
        }
        Instant now = clock.instant();
        if (existing.isEmpty()) {
            repo.insertPrescription(Ids.newId("rx"), visit, in, today);
            repo.event(visit.id(), now, "prescription", "doctor");
            records.prescription(visit.patientId(), visit.memberId(), visit.id(), me.id(), me.name(),
                    visit.hospitalName(), today, in.diagnosis());
            patientUser(visit).ifPresent(user -> notifications.push(user, Type.PRESCRIPTION,
                    L10n.of("New prescription", "नया पर्चा"),
                    L10n.of(me.name() + " added a prescription for " + visit.patientName() + ". It's in your records.",
                            me.name() + " ने " + visit.patientName() + " के लिए पर्चा जोड़ा। यह आपके रिकॉर्ड में है।"),
                    "/patient/appointments/" + visit.id()));
        } else {
            if (!repo.updatePrescription(visit.id(), in)) {
                throw new ApiException(ErrorCode.CONFLICT);
            }
            records.prescriptionChanged(visit.id(), existing.get().diagnosis(), in.diagnosis());
        }
        if (newFollowUp) {
            suggestFollowUp(me, visit, followUp);
        }
        activity.record(me.actor(), existing.isEmpty() ? "prescription.created" : "prescription.updated",
                "Appointment " + visit.code());
        return view(repo.doctorVisit(me.id(), visit.id(), false).orElseThrow());
    }

    /**
     * Suggests a follow-up after a confirmed or completed visit, 1 to 365 days from today. The
     * patient gets a reminder on that day and a notification with a link to book it. The same date
     * again changes nothing.
     */
    @Transactional
    public void setFollowUp(DoctorRef me, String appointmentId, LocalDate date) {
        Visit visit = lockWritable(me, appointmentId);
        if (date.equals(visit.followUpDate())) {
            return;
        }
        requireFollowUpDate(date, today(), "date");
        suggestFollowUp(me, visit, date);
    }

    private void suggestFollowUp(DoctorRef me, Visit visit, LocalDate date) {
        repo.setFollowUp(visit.id(), date, clock.instant());
        reminders.followUp(visit.patientId(), visit.memberId(), visit.id(), "Follow-up with " + me.name(), date,
                "Suggested after visit " + visit.code());
        patientUser(visit).ifPresent(user -> notifications.push(user, Type.REMINDER,
                L10n.of("Follow-up suggested", "फ़ॉलो-अप सुझाया गया"),
                L10n.of(me.name() + " suggested a follow-up around " + DATE_EN.format(date) + ". Book it when you're ready.",
                        me.name() + " ने " + DATE_HI.format(date) + " के आसपास फ़ॉलो-अप सुझाया है। सुविधा अनुसार बुक करें।"),
                "/patient/book/" + visit.doctorId() + "?followUpOf=" + visit.id()));
    }

    private ConsultationView view(Visit visit) {
        return new ConsultationView(visit.ref(), visit.writable(), repo.note(visit.id()).orElse(null),
                repo.prescription(visit.id()).orElse(null));
    }

    private Visit lockWritable(DoctorRef me, String appointmentId) {
        Visit visit = repo.doctorVisit(me.id(), appointmentId, true).orElseThrow(ConsultationService::notFound);
        if (!visit.writable()) {
            throw new ApiException(ErrorCode.NOT_ACTIVE, L10n.of(
                    "Notes, prescriptions and follow-ups are only for confirmed or completed visits.",
                    "नोट्स, पर्चा और फ़ॉलो-अप सिर्फ़ कन्फ़र्म या पूरी हुई विज़िट के लिए हैं।"));
        }
        return visit;
    }

    private static void requireContent(PrescriptionRequest in) {
        Map<String, String> errors = new LinkedHashMap<>();
        if (in.medicines().isEmpty() && in.advice().isEmpty()) {
            errors.put("medicines", "Add at least one medicine or one line of advice.");
        }
        if (PrescriptionRequest.length(in.advice()) > PrescriptionRequest.ADVICE_MAX) {
            errors.put("advice", "Use at most " + PrescriptionRequest.ADVICE_MAX + " characters for advice.");
        }
        if (PrescriptionRequest.length(in.tests()) > PrescriptionRequest.TESTS_MAX) {
            errors.put("tests", "Use at most " + PrescriptionRequest.TESTS_MAX + " characters for tests.");
        }
        if (!errors.isEmpty()) {
            throw ApiException.invalidFields(errors);
        }
    }

    static void requireFollowUpDate(LocalDate date, LocalDate today, String field) {
        if (!date.isAfter(today)) {
            throw ApiException.invalidFields(Map.of(field, "Pick a date after today."));
        }
        if (date.isAfter(today.plusDays(FOLLOW_UP_MAX_DAYS))) {
            throw ApiException.invalidFields(Map.of(field, "Pick a date within the next year."));
        }
    }

    private Optional<String> patientUser(Visit visit) {
        return repo.patientUserId(visit.patientId());
    }

    private LocalDate today() {
        return ClinicTime.today(clock, ClinicTime.INDIA);
    }

    static ApiException notFound() {
        return ApiException.notFound("Appointment not found.", "अपॉइंटमेंट नहीं मिला।");
    }
}

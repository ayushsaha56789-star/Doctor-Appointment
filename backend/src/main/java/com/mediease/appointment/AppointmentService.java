package com.mediease.appointment;

import com.mediease.activity.ActivityLog;
import com.mediease.activity.ActivityLog.Actor;
import com.mediease.activity.ActivityLog.Level;
import com.mediease.appointment.AppointmentRepository.BookingDoctor;
import com.mediease.appointment.AppointmentRepository.KeyedBooking;
import com.mediease.appointment.AppointmentRepository.ListFilter;
import com.mediease.appointment.AppointmentRepository.NewAppointment;
import com.mediease.appointment.AppointmentRepository.Owner;
import com.mediease.availability.AvailabilityService;
import com.mediease.availability.DoctorCalendar;
import com.mediease.availability.DoctorCalendars;
import com.mediease.availability.Slot;
import com.mediease.common.api.L10n;
import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import com.mediease.common.id.Ids;
import com.mediease.common.text.TextInputs;
import com.mediease.common.time.ClinicTime;
import com.mediease.doctor.DoctorRef;
import com.mediease.health.AppointmentReminders;
import com.mediease.notification.Notifications;
import com.mediease.notification.Notifications.Type;
import com.mediease.patient.FamilyMembers;
import com.mediease.patient.PatientRef;
import com.mediease.payment.SimulatedPayments;
import com.mediease.payment.SimulatedPayments.Party;
import com.mediease.policy.Policies;
import com.mediease.policy.Policies.Price;
import com.mediease.records.RecordShares;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;

/**
 * Booking and the appointment lifecycle, with the prototype's rules ({@code AppointmentService} in
 * the app): the price and status are worked out here, payments and refunds are simulated, and each
 * change adds a timeline step, in-app notifications and an activity entry. Changes lock the
 * appointment's row, and the database refuses overlapping bookings even when two requests race.
 */
@Service
public class AppointmentService {

    /** What an {@code Idempotency-Key} header may hold. */
    static final Pattern BOOKING_KEY = Pattern.compile("[A-Za-z0-9_-]{8,64}");

    /** Reminder preferences the booking flow offers, in minutes before the visit. */
    static final Set<Integer> REMINDER_CHOICES = Set.of(30, 60, 1440);
    static final int DEFAULT_REMINDER_MINUTES = 60;

    /** More digits than this in a payment label look like a card or account number. */
    private static final int MAX_LABEL_DIGITS = 8;
    /**
     * A UPI label as the app writes it: the demo QR, or a UPI ID (a handle, then @ and the bank's
     * letters). The handle is often the payer's mobile number, so it may have more digits.
     */
    private static final Pattern UPI_LABEL = Pattern.compile("UPI · (?:QR|[A-Za-z0-9_.-]{2,}@[A-Za-z]{2,})");
    /** A mobile number with its country code; card numbers have 13 to 19 digits. */
    private static final int MAX_UPI_DIGITS = 12;
    static final String FULL_NUMBER = "Don't enter full card or account numbers.";
    static final String BAD_UPI_ID = "Enter a UPI ID like name@bank.";

    private static final Map<String, String> METHOD_LABELS = Map.of("upi", "UPI", "card", "Card",
            "netbanking", "Net banking", "wallet", "Wallet", "pay-later", "Pay at clinic");

    /** Minutes before the start from which a doctor may complete a visit. */
    private static final int COMPLETE_EARLY_MINUTES = 15;

    static final String BAD_COUPON = "This coupon code isn't valid.";
    static final String FIRST_BOOKING_ONLY = "This coupon is only for your first booking.";

    /** Why the request timer cancels a request; the patient and doctor see it. */
    static final String EXPIRED_REASON = "The doctor didn't respond in time.";

    /** Timeline steps after which a visit's reminder is not shown again: one shown, or a move. */
    private static final Set<String> REMINDER_DONE = Set.of("reminder", "rescheduled");

    /** The booking page's own wording for a doctor who is not taking new patients. */
    static final L10n NOT_ACCEPTING = L10n.of(
            "This doctor is not taking new patients at the moment, but existing patients can still book.",
            "ये डॉक्टर अभी नए मरीज़ नहीं ले रहे हैं, पर पुराने मरीज़ बुक कर सकते हैं।");
    private static final L10n ONLY_UPCOMING = L10n.of("Only upcoming appointments can be rescheduled.",
            "केवल आने वाले अपॉइंटमेंट ही बदले जा सकते हैं।");
    private static final L10n TOO_MANY_RESCHEDULES = L10n.of(
            "This appointment has already been rescheduled " + Policies.MAX_RESCHEDULES + " times, the maximum.",
            "यह अपॉइंटमेंट पहले ही " + Policies.MAX_RESCHEDULES + " बार बदला जा चुका है, जो अधिकतम सीमा है।");
    private static final L10n TOO_LATE_TO_MOVE = L10n.of(
            "Appointments can't be moved less than " + Policies.RESCHEDULE_CUTOFF_HOURS + " hours before they start.",
            "शुरू होने से " + Policies.RESCHEDULE_CUTOFF_HOURS + " घंटे से कम पहले अपॉइंटमेंट नहीं बदले जा सकते।");
    private static final L10n NO_LONGER_FREE = L10n.of("That time is no longer free. Please pick another slot.",
            "यह समय अब खाली नहीं है। कृपया दूसरा स्लॉट चुनें।");
    private static final L10n ALREADY_STARTED = L10n.of("This appointment has already started, so it can't be cancelled.",
            "यह अपॉइंटमेंट शुरू हो चुका है, इसलिए रद्द नहीं किया जा सकता।");
    private static final L10n REQUEST_PASSED = L10n.of("The time of this request has passed.",
            "इस अनुरोध का समय निकल चुका है।");
    private static final L10n REQUEST_EXPIRED = L10n.of(
            "This request wasn't answered within " + Policies.REQUEST_RESPONSE_HOURS + " hours, so it has expired.",
            "इस अनुरोध का " + Policies.REQUEST_RESPONSE_HOURS + " घंटे में जवाब नहीं दिया गया, इसलिए इसकी समय-सीमा ख़त्म हो गई।");
    private static final L10n ACCEPT_FIRST = L10n.of("Accept this request before completing the visit.",
            "विज़िट पूरी करने से पहले यह अनुरोध स्वीकार करें।");
    private static final L10n TOO_EARLY_TO_COMPLETE = L10n.of(
            "You can complete a visit from " + COMPLETE_EARLY_MINUTES + " minutes before it starts.",
            "विज़िट शुरू होने से " + COMPLETE_EARLY_MINUTES + " मिनट पहले से ही पूरी की जा सकती है।");
    private static final L10n NOT_STARTED = L10n.of("You can mark a visit as missed once its time has started.",
            "विज़िट का समय शुरू होने के बाद ही उसे छूटा हुआ दर्ज किया जा सकता है।");

    /**
     * Who is acting.
     *
     * @param role {@code patient}, {@code doctor} or {@code admin}, as timelines and
     *             {@code cancelled_by} record it
     * @param id   their patient or doctor id; null for an admin, who may act on any appointment
     */
    public record Caller(String role, String id, Actor actor) {

        /** An admin, for the admin pages: they may see, cancel and change any appointment. */
        public static Caller admin(Actor actor) {
            return new Caller("admin", null, actor);
        }

        static Caller of(PatientRef patient) {
            return new Caller("patient", patient.id(), patient.actor());
        }

        static Caller of(DoctorRef doctor) {
            return new Caller("doctor", doctor.id(), doctor.actor());
        }

        boolean isPatient() {
            return "patient".equals(role);
        }

        boolean isAdmin() {
            return "admin".equals(role);
        }

        Owner owner() {
            return isPatient() ? Owner.PATIENT : Owner.DOCTOR;
        }
    }

    /** A booking, and whether an earlier request with the same {@code Idempotency-Key} made it. */
    record Booked(AppointmentView appointment, boolean replay) {
    }

    private final AppointmentRepository repository;
    private final AvailabilityService availability;
    private final DoctorCalendars calendars;
    private final FamilyMembers familyMembers;
    private final RecordShares recordShares;
    private final AppointmentReminders reminders;
    private final Notifications notifications;
    private final SimulatedPayments payments;
    private final ActivityLog activity;
    private final JsonMapper json;
    private final Clock clock;
    private final TransactionTemplate transaction;

    AppointmentService(AppointmentRepository repository, AvailabilityService availability, DoctorCalendars calendars,
                       FamilyMembers familyMembers, RecordShares recordShares, AppointmentReminders reminders,
                       Notifications notifications, SimulatedPayments payments, ActivityLog activity, JsonMapper json,
                       Clock clock, PlatformTransactionManager transactionManager) {
        this.repository = repository;
        this.availability = availability;
        this.calendars = calendars;
        this.familyMembers = familyMembers;
        this.recordShares = recordShares;
        this.reminders = reminders;
        this.notifications = notifications;
        this.payments = payments;
        this.activity = activity;
        this.json = json;
        this.clock = clock;
        this.transaction = new TransactionTemplate(transactionManager);
    }

    // ---- Price and booking -------------------------------------------------------

    /** What a visit would cost, as the payment step shows it. */
    public Price quote(String doctorId, String mode, String coupon) {
        BookingDoctor doctor = repository.doctor(doctorId).filter(BookingDoctor::active)
                .orElseThrow(() -> ApiException.notFound("Doctor not found.", "डॉक्टर नहीं मिले।"));
        if (!doctor.modes().contains(mode)) {
            throw new ApiException(ErrorCode.MODE_UNAVAILABLE);
        }
        String code = TextInputs.optional(coupon);
        if (code != null && Policies.coupon(code).isEmpty()) {
            throw ApiException.invalidFields(Map.of("coupon", BAD_COUPON));
        }
        return Policies.price(doctor.feeFor(mode), code);
    }

    /**
     * Books a visit. With an {@code idempotencyKey}, a retry of the same booking (after a timeout,
     * say) returns the appointment the first request made instead of booking twice. The key is
     * tied to the request it first came with: the same key with other details is refused with
     * {@code key-reused}, so a client that reuses keys by mistake finds out.
     */
    public Booked book(PatientRef patient, BookingRequest request, String idempotencyKey) {
        String key = bookingKey(idempotencyKey);
        String requestHash = key == null ? null : requestHash(request);
        if (key != null) {
            Optional<KeyedBooking> earlier = repository.bookingForKey(patient.id(), key);
            if (earlier.isPresent()) {
                return replay(earlier.get(), requestHash);
            }
        }
        String id;
        try {
            id = transaction.execute(status -> insertBooking(patient, request, key, requestHash));
        } catch (DataIntegrityViolationException e) {
            // Two requests with the same key raced: the other one booked it.
            KeyedBooking raced = key == null ? null : repository.bookingForKey(patient.id(), key).orElse(null);
            if (raced == null) {
                throw e;
            }
            return replay(raced, requestHash);
        }
        return new Booked(viewOf(id), false);
    }

    /** The booking an earlier request with the key made, if this request is a retry of it. */
    private Booked replay(KeyedBooking earlier, String requestHash) {
        if (earlier.requestHash() != null && !earlier.requestHash().equals(requestHash)) {
            throw new ApiException(ErrorCode.KEY_REUSED);
        }
        return new Booked(viewOf(earlier.id()), true);
    }

    /** SHA-256 of the request as JSON, after the trimming {@link BookingRequest} does. */
    private String requestHash(BookingRequest request) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(json.writeValueAsBytes(request));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is missing from this Java runtime", e);
        }
    }

    /**
     * What is wrong with how a payment is labelled, or null. Every digit counts, whatever separates
     * them and whichever script writes them, so a full card or account number can't get through.
     * A UPI label must be a UPI ID (or the demo QR), which may be a mobile number.
     */
    static String methodLabelProblem(String method, String label) {
        if (label == null) {
            return null;
        }
        long digits = label.codePoints().filter(Character::isDigit).count();
        if ("upi".equals(method)) {
            if (!UPI_LABEL.matcher(label).matches()) {
                return BAD_UPI_ID;
            }
            return digits > MAX_UPI_DIGITS ? FULL_NUMBER : null;
        }
        return digits > MAX_LABEL_DIGITS ? FULL_NUMBER : null;
    }

    private String insertBooking(PatientRef patient, BookingRequest r, String key, String requestHash) {
        BookingDoctor doctor = repository.doctor(r.doctorId()).filter(BookingDoctor::active)
                .orElseThrow(() -> new ApiException(ErrorCode.DOCTOR_UNAVAILABLE));
        if (!doctor.modes().contains(r.mode())) {
            throw new ApiException(ErrorCode.MODE_UNAVAILABLE);
        }
        int reminderMinutes = r.reminderMinutesBefore() == null ? DEFAULT_REMINDER_MINUTES : r.reminderMinutesBefore();
        Map<String, String> fields = new LinkedHashMap<>();
        Optional<Policies.Coupon> coupon = Policies.coupon(r.coupon());
        if (r.coupon() != null && coupon.isEmpty()) {
            fields.put("coupon", BAD_COUPON);
        } else if (coupon.isPresent() && coupon.get().firstBookingOnly()) {
            // Locked first, so two first bookings sent at once can't both use the coupon.
            repository.lockPatient(patient.id());
            if (repository.hasBooked(patient.id())) {
                fields.put("coupon", FIRST_BOOKING_ONLY);
            }
        }
        if (!REMINDER_CHOICES.contains(reminderMinutes)) {
            fields.put("reminderMinutesBefore", "Choose 30 minutes, 1 hour or 1 day before.");
        }
        String labelProblem = methodLabelProblem(r.method(), r.methodLabel());
        if (labelProblem != null) {
            fields.put("methodLabel", labelProblem);
        }
        if (!fields.isEmpty()) {
            throw ApiException.invalidFields(fields);
        }
        String memberName = familyMembers.requireActive(patient.id(), r.memberId());
        if (!doctor.acceptingNewPatients() && !repository.hasSeen(doctor.id(), patient.id(), r.memberId())) {
            throw new ApiException(ErrorCode.DOCTOR_UNAVAILABLE, NOT_ACCEPTING);
        }
        if (r.followUpOf() != null && !repository.belongsTo(r.followUpOf(), patient.id())) {
            throw ApiException.invalidFields(Map.of("followUpOf", "Choose one of your own appointments."));
        }
        DoctorCalendar calendar = calendars.find(doctor.id())
                .orElseThrow(() -> new ApiException(ErrorCode.DOCTOR_UNAVAILABLE));
        requireFree(doctor.id(), r.date(), r.time(), null, null);
        if (Boolean.TRUE.equals(r.simulateFailure())) {
            throw new ApiException(ErrorCode.PAYMENT_FAILED);
        }

        Instant now = clock.instant();
        LocalTime time = LocalTime.parse(r.time());
        Price price = Policies.price(doctor.feeFor(r.mode()), r.coupon());
        boolean payLater = "pay-later".equals(r.method());
        boolean confirmed = doctor.instantBooking();
        Instant startsAt = ClinicTime.at(r.date(), time, calendar.zone());
        String id = Ids.newId("a");
        String code = Ids.appointmentCode();
        String patientName = memberName != null ? memberName : patient.name();
        repository.insert(new NewAppointment(id, code, patient.id(), r.memberId(), patientName, doctor.id(),
                doctor.hospitalId(), r.date(), time, calendar.slotMinutes(), startsAt,
                startsAt.plus(Duration.ofMinutes(calendar.slotMinutes())), r.mode(), confirmed ? "confirmed" : "pending",
                r.reason(), r.symptoms(), r.notes(), r.sharedRecordIds(), price, payLater ? "pay-later" : "paid",
                r.followUpOf(), reminderMinutes, key, requestHash, now));

        repository.event(id, now, "booked", "patient", null);
        if (!payLater) {
            String label = r.methodLabel() != null ? r.methodLabel() : METHOD_LABELS.get(r.method());
            payments.charge(new Party(id, patient.id(), doctor.id()), price, r.method(), label, now);
            repository.event(id, now, "payment", "patient", "Simulated payment of " + SlotText.rupees(price.total()));
        }
        if (confirmed) {
            repository.event(id, now, "confirmed", "system", "Instant booking");
        }
        recordShares.grant(patient.id(), doctor.id(), r.sharedRecordIds());
        boolean video = "video".equals(r.mode());
        reminders.booked(patient.id(), r.memberId(), id, (video ? "Video consultation" : "Visit") + " with " + doctor.name(),
                r.date(), time, "Booking " + code);

        L10n when = SlotText.of(r.date(), time);
        String patientLink = "/patient/appointments/" + id;
        if (confirmed) {
            notifications.push(patient.userId(), Type.APPOINTMENT,
                    L10n.of("Appointment confirmed", "अपॉइंटमेंट कन्फ़र्म हो गया"),
                    L10n.of(doctor.name() + " · " + when.en() + " · " + code, doctor.name() + " · " + when.hi() + " · " + code),
                    patientLink);
        } else {
            int hours = Policies.REQUEST_RESPONSE_HOURS;
            notifications.push(patient.userId(), Type.APPOINTMENT,
                    L10n.of("Request sent to the doctor", "डॉक्टर को अनुरोध भेजा गया"),
                    L10n.of(doctor.name() + " will respond within " + hours + " hours. Booking " + code + ".",
                            doctor.name() + " " + hours + " घंटे में जवाब देंगे। बुकिंग " + code + "।"),
                    patientLink);
        }
        if (doctor.userId() != null) {
            notifications.push(doctor.userId(), confirmed ? Type.APPOINTMENT : Type.REQUEST,
                    confirmed ? L10n.of("New appointment", "नया अपॉइंटमेंट")
                            : L10n.of("New appointment request", "नया अपॉइंटमेंट अनुरोध"),
                    L10n.of(patientName + " · " + when.en() + " · " + (video ? "Video" : "In-person"),
                            patientName + " · " + when.hi() + " · " + (video ? "वीडियो" : "क्लिनिक")),
                    confirmed ? "/doctor/appointments" : "/doctor/requests", !confirmed);
        }
        activity.record(patient.actor(), "appointment.booked", "Appointment " + code,
                doctor.name() + " · " + when.en(), Level.INFO);
        return id;
    }

    /** The header's key, or null when there is none; a malformed key is refused rather than ignored. */
    private static String bookingKey(String header) {
        String key = TextInputs.optional(header);
        if (key != null && !BOOKING_KEY.matcher(key).matches()) {
            throw ApiException.invalidFields(Map.of("idempotencyKey",
                    "Use 8 to 64 letters, digits, dashes or underscores."));
        }
        return key;
    }

    // ---- Reading -----------------------------------------------------------------

    public AppointmentView view(Caller caller, String id) {
        return repository.view(id)
                .filter(v -> caller.isAdmin() || caller.id().equals(caller.isPatient() ? v.patientId() : v.doctorId()))
                .orElseThrow(AppointmentService::notFound);
    }

    public AppointmentPage list(Caller caller, ListFilter filter) {
        if (caller.isAdmin()) {
            throw new IllegalArgumentException("An admin lists appointments through the admin API");
        }
        return repository.page(caller.owner(), caller.id(), filter, clock.instant());
    }

    /** The doctor's slots on a date for moving this appointment, its own time counted as free. */
    public List<Slot> rescheduleSlots(Caller caller, String id, LocalDate date) {
        AppointmentView appointment = view(caller, id);
        return availability.slots(appointment.doctorId(), date, appointment.id());
    }

    // ---- Lifecycle ---------------------------------------------------------------

    /**
     * Moves an active appointment. Patients may move one at most {@value Policies#MAX_RESCHEDULES}
     * times and not within {@value Policies#RESCHEDULE_CUTOFF_HOURS} hours of the start; doctors
     * may move any active appointment, and their moves are not counted.
     */
    @Transactional
    public AppointmentView reschedule(Caller caller, String id, RescheduleRequest request) {
        Appointment a = lock(caller, id);
        Instant now = clock.instant();
        L10n block = caller.isPatient() ? rescheduleBlock(a, now) : a.active() ? null : ONLY_UPCOMING;
        if (block != null) {
            throw new ApiException(ErrorCode.RESCHEDULE_BLOCKED, block);
        }
        LocalTime time = LocalTime.parse(request.time());
        if (request.date().equals(a.date()) && time.equals(a.time())) {
            throw ApiException.invalidFields(Map.of("time", "Pick a different time."));
        }
        DoctorCalendar calendar = calendars.find(a.doctorId())
                .orElseThrow(() -> new ApiException(ErrorCode.DOCTOR_UNAVAILABLE));
        requireFree(a.doctorId(), request.date(), request.time(), a.id(), NO_LONGER_FREE);

        Instant startsAt = ClinicTime.at(request.date(), time, calendar.zone());
        repository.move(id, request.date(), time, calendar.slotMinutes(), startsAt,
                startsAt.plus(Duration.ofMinutes(calendar.slotMinutes())), caller.isPatient(), now);
        L10n from = a.when();
        L10n to = SlotText.of(request.date(), time);
        String change = from.en() + " → " + to.en();
        repository.event(id, now, "rescheduled", caller.role(), change);
        reminders.moved(id, request.date(), time);

        L10n title = L10n.of("Appointment rescheduled", "अपॉइंटमेंट का समय बदला");
        L10n body = L10n.of(a.code() + ": " + change, a.code() + ": " + from.hi() + " → " + to.hi());
        if (caller.isPatient()) {
            notifyDoctor(a, Type.APPOINTMENT, title, body, false);
        } else {
            notifications.push(a.patientUserId(), Type.APPOINTMENT, title,
                    L10n.of(a.doctorName() + ": " + body.en(), a.doctorName() + ": " + body.hi()), a.patientLink());
        }
        activity.record(caller.actor(), "appointment.rescheduled", a.target(), change, Level.INFO);
        return viewOf(id);
    }

    /**
     * Cancels an appointment that has not started. A patient gets a full simulated refund for a
     * request or at least {@value Policies#FREE_CANCEL_HOURS} hours ahead; a doctor's or an admin's
     * cancellation always refunds in full.
     */
    @Transactional
    public CancelResult cancel(Caller caller, String id, String reason) {
        Appointment a = lock(caller, id);
        Instant now = clock.instant();
        if (!a.active()) {
            throw new ApiException(ErrorCode.NOT_ACTIVE);
        }
        if (a.started(now)) {
            throw new ApiException(ErrorCode.NOT_ACTIVE, ALREADY_STARTED);
        }
        int due = caller.isPatient() ? patientRefund(a, now) : paid(a) ? a.total() : 0;
        repository.cancel(id, reason, caller.role(), now);
        repository.event(id, now, "cancelled", caller.role(), reason);
        int refund = refund(a, due, now);
        reminders.cancelled(id);

        if (caller.isPatient()) {
            L10n when = a.when();
            notifyDoctor(a, Type.APPOINTMENT, L10n.of("Appointment cancelled by patient", "मरीज़ ने अपॉइंटमेंट रद्द किया"),
                    L10n.of(a.patientName() + " · " + when.en() + " (" + a.code() + ")",
                            a.patientName() + " · " + when.hi() + " (" + a.code() + ")"), false);
        }
        notifyDoctorOfAdmin(caller, a, "cancelled", "रद्द");
        String amount = SlotText.rupees(refund);
        notifications.push(a.patientUserId(), Type.APPOINTMENT, L10n.of("Appointment cancelled", "अपॉइंटमेंट रद्द हुआ"),
                L10n.of(a.doctorName() + " · " + a.code() + (caller.isAdmin() ? " was cancelled by MediEase." : ".")
                                + (refund > 0 ? " A simulated refund of " + amount + " was issued." : ""),
                        a.doctorName() + " · " + a.code() + (caller.isAdmin() ? " को MediEase ने रद्द किया।" : "।")
                                + (refund > 0 ? " " + amount + " का सिम्युलेटेड रिफ़ंड जारी किया गया।" : "")),
                a.patientLink(), !caller.isPatient());
        activity.record(caller.actor(), "appointment.cancelled", a.target(), reason,
                caller.isAdmin() ? Level.WARNING : Level.INFO);
        return new CancelResult(refund, viewOf(id));
    }

    /** A doctor accepts a request. Accepting an accepted one changes nothing. */
    @Transactional
    public AppointmentView accept(Caller doctor, String id) {
        Appointment a = lock(doctor, id);
        Instant now = clock.instant();
        if ("confirmed".equals(a.status())) {
            return viewOf(id);
        }
        if (!"pending".equals(a.status())) {
            throw new ApiException(ErrorCode.NOT_ACTIVE);
        }
        if (a.started(now)) {
            throw new ApiException(ErrorCode.NOT_ACTIVE, REQUEST_PASSED);
        }
        if (requestOverdue(a, now)) {
            throw new ApiException(ErrorCode.NOT_ACTIVE, REQUEST_EXPIRED);
        }
        repository.setStatus(id, "confirmed", now);
        repository.event(id, now, "confirmed", doctor.role(), null);
        L10n when = a.when();
        notifications.push(a.patientUserId(), Type.APPOINTMENT,
                L10n.of("Your appointment is confirmed", "आपका अपॉइंटमेंट कन्फ़र्म हो गया"),
                L10n.of(a.doctorName() + " accepted your request for " + when.en() + ".",
                        a.doctorName() + " ने " + when.hi() + " का आपका अनुरोध स्वीकार किया।"),
                a.patientLink());
        notifyDoctorOfAdmin(doctor, a, "confirmed", "कन्फ़र्म");
        activity.record(doctor.actor(), "appointment.accepted", a.target());
        return viewOf(id);
    }

    /** A doctor declines a request; anything paid is refunded in full (simulated). */
    @Transactional
    public AppointmentView reject(Caller doctor, String id, String reason) {
        Appointment a = lock(doctor, id);
        Instant now = clock.instant();
        if ("rejected".equals(a.status())) {
            return viewOf(id);
        }
        if (!"pending".equals(a.status())) {
            throw new ApiException(ErrorCode.NOT_ACTIVE);
        }
        repository.reject(id, reason, now);
        repository.event(id, now, "rejected", doctor.role(), reason);
        int refund = refund(a, paid(a) ? a.total() : 0, now);
        reminders.cancelled(id);

        String why = withoutFinalStop(reason);
        String amount = SlotText.rupees(refund);
        notifications.push(a.patientUserId(), Type.APPOINTMENT,
                L10n.of("Appointment request declined", "अपॉइंटमेंट अनुरोध अस्वीकार"),
                L10n.of(a.doctorName() + " couldn't take this booking: " + why + "."
                                + (refund > 0 ? " A full simulated refund of " + amount + " was issued." : ""),
                        a.doctorName() + " यह बुकिंग नहीं ले सके: " + why + "।"
                                + (refund > 0 ? " " + amount + " का पूरा सिम्युलेटेड रिफ़ंड जारी किया गया।" : "")),
                a.patientLink(), true);
        notifyDoctorOfAdmin(doctor, a, "declined", "अस्वीकार");
        activity.record(doctor.actor(), "appointment.rejected", a.target(), reason, Level.INFO);
        return viewOf(id);
    }

    /**
     * A doctor completes a confirmed visit, from {@value #COMPLETE_EARLY_MINUTES} minutes before it
     * starts. A visit paid at the clinic gets its simulated payment now.
     */
    @Transactional
    public AppointmentView complete(Caller doctor, String id) {
        Appointment a = lock(doctor, id);
        Instant now = clock.instant();
        if ("completed".equals(a.status())) {
            return viewOf(id);
        }
        if ("pending".equals(a.status())) {
            throw new ApiException(ErrorCode.NOT_ACTIVE, ACCEPT_FIRST);
        }
        if (!"confirmed".equals(a.status())) {
            throw new ApiException(ErrorCode.NOT_ACTIVE);
        }
        if (now.isBefore(a.startsAt().minus(Duration.ofMinutes(COMPLETE_EARLY_MINUTES)))) {
            throw new ApiException(ErrorCode.NOT_ACTIVE, TOO_EARLY_TO_COMPLETE);
        }
        if ("pay-later".equals(a.paymentStatus())) {
            payments.charge(a.party(), a.price(), "pay-later", SimulatedPayments.PAID_AT_CLINIC, now);
            repository.setPaymentStatus(id, "paid", now);
            repository.event(id, now, "payment", doctor.role(),
                    "Simulated payment of " + SlotText.rupees(a.total()) + " at the clinic");
        }
        repository.setStatus(id, "completed", now);
        repository.event(id, now, "completed", doctor.role(), null);
        repository.countPatientServed(a.doctorId());
        reminders.completed(id);
        notifications.push(a.patientUserId(), Type.REVIEW, L10n.of("How was your visit?", "आपकी विज़िट कैसी रही?"),
                L10n.of("Rate your consultation with " + a.doctorName() + ". It helps other patients.",
                        a.doctorName() + " के साथ अपने परामर्श को रेटिंग दें। इससे दूसरे मरीज़ों को मदद मिलती है।"),
                a.patientLink());
        notifyDoctorOfAdmin(doctor, a, "completed", "पूरा");
        activity.record(doctor.actor(), "appointment.completed", a.target());
        return viewOf(id);
    }

    /** A doctor marks a confirmed visit as missed, once its time has started. */
    @Transactional
    public AppointmentView noShow(Caller doctor, String id) {
        Appointment a = lock(doctor, id);
        Instant now = clock.instant();
        if ("no-show".equals(a.status())) {
            return viewOf(id);
        }
        if (!"confirmed".equals(a.status())) {
            throw new ApiException(ErrorCode.NOT_ACTIVE);
        }
        if (!a.started(now)) {
            throw new ApiException(ErrorCode.NOT_ACTIVE, NOT_STARTED);
        }
        repository.setStatus(id, "no-show", now);
        repository.event(id, now, "no-show", doctor.role(), "Marked as missed");
        notifyMissed(a);
        notifyDoctorOfAdmin(doctor, a, "marked as missed", "छूटा हुआ दर्ज");
        activity.record(doctor.actor(), "appointment.no-show", a.target());
        return viewOf(id);
    }

    private void notifyMissed(Appointment a) {
        notifications.push(a.patientUserId(), Type.APPOINTMENT, L10n.of("Missed appointment", "छूटा हुआ अपॉइंटमेंट"),
                L10n.of("Your appointment " + a.code() + " was marked as missed. You can book a new time any time.",
                        "आपका अपॉइंटमेंट " + a.code() + " छूटा हुआ दर्ज हुआ। आप कभी भी नया समय बुक कर सकते हैं।"),
                a.patientLink());
    }

    // ---- Timers (AppointmentTimers) ------------------------------------------------
    // Each one locks the appointment and checks it again, so it can't clash with a doctor or
    // patient acting at the same moment: whoever locks first wins, and the other sees the result.

    /**
     * Cancels a request the doctor did not answer within {@value Policies#REQUEST_RESPONSE_HOURS}
     * hours or before its time came; anything paid is refunded in full (simulated). Returns whether
     * it was still due.
     */
    @Transactional
    public boolean expireRequest(String id) {
        Appointment a = repository.lockById(id).orElse(null);
        Instant now = clock.instant();
        if (a == null || !"pending".equals(a.status()) || !requestOverdue(a, now)) {
            return false;
        }
        repository.cancel(id, EXPIRED_REASON, "system", now);
        repository.event(id, now, "cancelled", "system", EXPIRED_REASON);
        int refund = refund(a, paid(a) ? a.total() : 0, now);
        reminders.cancelled(id);

        L10n when = a.when();
        String amount = SlotText.rupees(refund);
        L10n title = L10n.of("Request expired", "अनुरोध की समय-सीमा ख़त्म");
        notifications.push(a.patientUserId(), Type.APPOINTMENT, title,
                L10n.of(a.doctorName() + " didn't respond to your request for " + when.en() + " (" + a.code() + ")."
                                + (refund > 0 ? " A full simulated refund of " + amount + " was issued." : "")
                                + " Please book another time.",
                        a.doctorName() + " ने " + when.hi() + " (" + a.code() + ") के आपके अनुरोध का जवाब नहीं दिया।"
                                + (refund > 0 ? " " + amount + " का पूरा सिम्युलेटेड रिफ़ंड जारी किया गया।" : "")
                                + " कृपया दूसरा समय बुक करें।"),
                a.patientLink(), true);
        notifyDoctor(a, Type.REQUEST, title,
                L10n.of(a.patientName() + " · " + when.en() + " (" + a.code() + ") wasn't answered in time.",
                        a.patientName() + " · " + when.hi() + " (" + a.code() + ") का समय पर जवाब नहीं दिया गया।"), false);
        activity.record(Actor.SYSTEM, "appointment.expired", a.target(), EXPIRED_REASON, Level.INFO);
        return true;
    }

    /**
     * Marks a confirmed visit as missed when nobody completed it within
     * {@value Policies#MISSED_AFTER_HOURS} hours of its end, as a doctor's "missed" would (no
     * refund). Returns whether it was still due.
     */
    @Transactional
    public boolean closeMissed(String id) {
        Appointment a = repository.lockById(id).orElse(null);
        Instant now = clock.instant();
        if (a == null || !"confirmed".equals(a.status())
                || now.isBefore(a.endsAt().plus(Duration.ofHours(Policies.MISSED_AFTER_HOURS)))) {
            return false;
        }
        repository.setStatus(id, "no-show", now);
        repository.event(id, now, "no-show", "system", "Marked as missed");
        notifyMissed(a);
        L10n when = a.when();
        int hours = Policies.MISSED_AFTER_HOURS;
        notifyDoctor(a, Type.APPOINTMENT, L10n.of("Visit marked as missed", "विज़िट छूटी हुई दर्ज हुई"),
                L10n.of(a.patientName() + " · " + when.en() + " (" + a.code() + ") wasn't marked complete within "
                                + hours + " hours.",
                        a.patientName() + " · " + when.hi() + " (" + a.code() + ") को " + hours
                                + " घंटे में पूरा दर्ज नहीं किया गया।"), false);
        activity.record(Actor.SYSTEM, "appointment.no-show", a.target(),
                "Not completed within " + hours + " hours of the visit", Level.INFO);
        return true;
    }

    /**
     * Shows the patient's visit reminder in the app (nothing is sent by SMS or email), once per
     * reminder time. Returns whether it was still due.
     */
    @Transactional
    public boolean remind(String id) {
        Appointment a = repository.lockById(id).orElse(null);
        Instant now = clock.instant();
        if (a == null || !"confirmed".equals(a.status()) || a.reminderMinutesBefore() == null || a.started(now)) {
            return false;
        }
        Instant remindAt = a.startsAt().minus(Duration.ofMinutes(a.reminderMinutesBefore()));
        if (now.isBefore(remindAt) || !a.createdAt().isBefore(remindAt)
                || repository.hasEventSince(id, REMINDER_DONE, remindAt)) {
            return false;
        }
        repository.event(id, now, "reminder", "system", "In-app reminder shown");
        L10n when = a.when();
        String forEn = a.memberId() != null ? " · for " + a.patientName() : "";
        String forHi = a.memberId() != null ? " · " + a.patientName() + " के लिए" : "";
        String whereEn = a.video()
                ? " You can join the video call from " + Policies.VIDEO_JOIN_EARLY_MINUTES + " minutes before."
                : " At " + a.hospitalName() + ".";
        String whereHi = a.video()
                ? " आप " + Policies.VIDEO_JOIN_EARLY_MINUTES + " मिनट पहले से वीडियो कॉल से जुड़ सकते हैं।"
                : " स्थान: " + a.hospitalName() + "।";
        notifications.push(a.patientUserId(), Type.REMINDER, L10n.of("Appointment reminder", "अपॉइंटमेंट रिमाइंडर"),
                L10n.of(a.doctorName() + " · " + when.en() + forEn + "." + whereEn,
                        a.doctorName() + " · " + when.hi() + forHi + "।" + whereHi),
                a.patientLink());
        return true;
    }

    /** Whether the doctor's time to answer a request is up: a day after it was made, or its start. */
    static boolean requestOverdue(Appointment a, Instant now) {
        Instant answerBy = a.createdAt().plus(Duration.ofHours(Policies.REQUEST_RESPONSE_HOURS));
        return !now.isBefore(answerBy) || a.started(now);
    }

    // ---- Rules -------------------------------------------------------------------

    /** Why a patient may not move the appointment now, or null when they may. */
    static L10n rescheduleBlock(Appointment a, Instant now) {
        if (!a.active()) {
            return ONLY_UPCOMING;
        }
        if (a.rescheduleCount() >= Policies.MAX_RESCHEDULES) {
            return TOO_MANY_RESCHEDULES;
        }
        if (Duration.between(now, a.startsAt()).compareTo(Duration.ofHours(Policies.RESCHEDULE_CUTOFF_HOURS)) < 0) {
            return TOO_LATE_TO_MOVE;
        }
        return null;
    }

    /** The simulated refund when the patient cancels now. */
    static int patientRefund(Appointment a, Instant now) {
        if (!paid(a)) {
            return 0;
        }
        if ("pending".equals(a.status())
                || Duration.between(now, a.startsAt()).compareTo(Duration.ofHours(Policies.FREE_CANCEL_HOURS)) >= 0) {
            return a.total();
        }
        return (int) Math.round(a.fee() * Policies.LATE_CANCEL_REFUND_PERCENT / 100.0);
    }

    private static boolean paid(Appointment a) {
        return "paid".equals(a.paymentStatus());
    }

    /** Refunds the online payment (simulated); returns what was refunded. */
    private int refund(Appointment a, int amount, Instant now) {
        if (amount <= 0 || !payments.refund(a.id(), amount, now)) {
            return 0;
        }
        repository.setPaymentStatus(a.id(), "refunded", now);
        repository.event(a.id(), now, "refund", "system", "Simulated refund of " + SlotText.rupees(amount));
        return amount;
    }

    /** Throws unless the slot exists and is free; {@code takenMessage} null keeps the default. */
    private void requireFree(String doctorId, LocalDate date, String time, String ignoreAppointmentId, L10n takenMessage) {
        Slot slot = availability.slots(doctorId, date, ignoreAppointmentId).stream()
                .filter(s -> s.time().equals(time))
                .findFirst()
                .orElseThrow(() -> ApiException.invalidFields(Map.of("time", "Pick one of the doctor's open times.")));
        if (slot.available()) {
            return;
        }
        if ("booked".equals(slot.reason())) {
            throw new ApiException(ErrorCode.SLOT_TAKEN, takenMessage);
        }
        throw ApiException.invalidFields(Map.of("time",
                "Pick a time at least " + Policies.MIN_LEAD_MINUTES + " minutes from now."));
    }

    private void notifyDoctor(Appointment a, Type type, L10n title, L10n body, boolean high) {
        if (a.doctorUserId() != null) {
            notifications.push(a.doctorUserId(), type, title, body, "/doctor/appointments", high);
        }
    }

    /** Tells the doctor when an admin, not they, changed their appointment. */
    private void notifyDoctorOfAdmin(Caller caller, Appointment a, String change, String changeHi) {
        if (!caller.isAdmin()) {
            return;
        }
        L10n when = a.when();
        notifyDoctor(a, Type.APPOINTMENT, L10n.of("An admin changed an appointment", "एडमिन ने एक अपॉइंटमेंट बदला"),
                L10n.of(a.patientName() + " · " + when.en() + " (" + a.code() + ") was " + change + " by MediEase.",
                        a.patientName() + " · " + when.hi() + " (" + a.code() + ") को MediEase ने " + changeHi
                                + " किया।"), true);
    }

    private Appointment lock(Caller caller, String id) {
        return (caller.isAdmin() ? repository.lockById(id) : repository.lock(id, caller.owner(), caller.id()))
                .orElseThrow(AppointmentService::notFound);
    }

    private AppointmentView viewOf(String id) {
        return repository.view(id).orElseThrow(AppointmentService::notFound);
    }

    private static String withoutFinalStop(String text) {
        String out = text.strip();
        while (!out.isEmpty() && ".।!".indexOf(out.charAt(out.length() - 1)) >= 0) {
            out = out.substring(0, out.length() - 1).strip();
        }
        return out.isEmpty() ? text.strip() : out;
    }

    static ApiException notFound() {
        return ApiException.notFound("Appointment not found.", "अपॉइंटमेंट नहीं मिला।");
    }
}

package com.mediease.clinical;

import com.mediease.clinical.ClinicalRepository.Member;
import com.mediease.clinical.ClinicalRepository.Owner;
import com.mediease.common.error.ApiException;
import com.mediease.common.time.ClinicTime;
import com.mediease.doctor.DoctorRef;
import com.mediease.patient.PatientRef;
import java.text.Collator;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.Period;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The clinical pages, worked out as the app works them out: a doctor's patients, follow-ups and
 * prescriptions, and a patient's prescriptions and visit summaries.
 */
@Service
@Transactional(readOnly = true)
public class ClinicalQueries {

    /** Bookings that make someone the doctor's patient. */
    static final Set<String> COUNTED = Set.of("pending", "confirmed", "completed", "no-show", "cancelled");
    /** Bookings that count as a follow-up being booked. */
    static final Set<String> LIVE = Set.of("pending", "confirmed", "completed");
    /** How far back a completed visit with no follow-up is listed. */
    static final int UNSET_DAYS = 60;
    static final int RECENT_DAYS = 30;
    static final int PATIENTS_PAGE = 12;
    static final int PRESCRIPTIONS_PAGE = 10;
    static final int MAX_PAGE = 50;
    static final List<String> FOLLOW_UP_STATES = List.of("upcoming", "overdue", "booked", "unset");

    private static final Collator NAMES = Collator.getInstance(Locale.forLanguageTag("en-IN"));
    private static final Comparator<PatientSummary> BY_NAME = Comparator.comparing(PatientSummary::name, NAMES);

    private final ClinicalRepository repo;
    private final Clock clock;

    ClinicalQueries(ClinicalRepository repo, Clock clock) {
        this.repo = repo;
        this.clock = clock;
    }

    // ---- Follow-ups -----------------------------------------------------------------

    /**
     * The doctor's follow-ups: suggested and not booked yet ({@code upcoming} or {@code overdue}),
     * booked, and recent completed visits with none suggested ({@code unset}).
     */
    public FollowUpList followUps(DoctorRef me, String state) {
        if (state != null && !FOLLOW_UP_STATES.contains(state)) {
            throw ApiException.invalidFields(Map.of("state", "Choose upcoming, overdue, booked or unset."));
        }
        LocalDate today = today();
        List<Visit> visits = repo.followUpVisits(me.id(), today.minusDays(UNSET_DAYS));
        Map<String, Visit> earliestBooking = new LinkedHashMap<>();
        visits.stream()
                .filter(v -> v.followUpOf() != null && LIVE.contains(v.status()))
                .sorted(Comparator.comparing(Visit::when).thenComparing(Visit::id))
                .forEach(v -> earliestBooking.putIfAbsent(v.followUpOf(), v));

        List<FollowUpRow> upcoming = new ArrayList<>();
        List<FollowUpRow> overdue = new ArrayList<>();
        List<FollowUpRow> booked = new ArrayList<>();
        List<FollowUpRow> unset = new ArrayList<>();
        for (Visit origin : visits) {
            Visit booking = earliestBooking.get(origin.id());
            boolean canFollowUp = Visit.WRITABLE.contains(origin.status());
            if (booking == null && !canFollowUp) {
                continue;
            }
            LocalDate due = origin.followUpDate();
            Integer days = due == null ? null : (int) ChronoUnit.DAYS.between(today, due);
            if (booking != null) {
                booked.add(new FollowUpRow("booked", due, days, origin.ref(), booking.ref()));
            } else if (due != null) {
                (days >= 0 ? upcoming : overdue).add(new FollowUpRow(days >= 0 ? "upcoming" : "overdue", due, days,
                        origin.ref(), null));
            } else if ("completed".equals(origin.status()) && origin.followUpOf() == null
                    && !origin.date().isBefore(today.minusDays(UNSET_DAYS))) {
                unset.add(new FollowUpRow("unset", null, null, origin.ref(), null));
            }
        }
        Comparator<FollowUpRow> byDue = Comparator.comparing(FollowUpRow::due).thenComparing(r -> r.origin().id());
        upcoming.sort(byDue);
        overdue.sort(byDue);
        booked.sort(Comparator.comparing((FollowUpRow r) -> r.booking().date() + " " + r.booking().time())
                .thenComparing(r -> r.booking().id()));
        unset.sort(Comparator.comparing((FollowUpRow r) -> r.origin().date() + " " + r.origin().time()).reversed()
                .thenComparing(r -> r.origin().id()));

        Map<String, List<FollowUpRow>> byState = Map.of("upcoming", upcoming, "overdue", overdue, "booked", booked,
                "unset", unset);
        List<FollowUpRow> items = state != null ? byState.get(state)
                : FOLLOW_UP_STATES.stream().flatMap(s -> byState.get(s).stream()).toList();
        return new FollowUpList(List.copyOf(items),
                new FollowUpList.Counts(upcoming.size(), overdue.size(), booked.size(), unset.size()));
    }

    // ---- Patients -------------------------------------------------------------------

    /**
     * The people the doctor has bookings with, searched by name, account holder, city, condition,
     * booking reason or code.
     *
     * @param show {@code all}, {@code upcoming} (with a visit coming up) or {@code family} (family members)
     * @param sort {@code last} (latest visit first), {@code name}, {@code visits} (most first) or
     *             {@code next} (soonest coming visit first)
     */
    public PatientPage patients(DoctorRef me, String q, String show, String sort, int page, Integer size) {
        Predicate<PatientSummary> shown = switch (show == null ? "all" : show) {
            case "all" -> p -> true;
            case "upcoming" -> p -> p.nextVisit() != null;
            case "family" -> p -> p.memberId() != null;
            default -> throw ApiException.invalidFields(Map.of("show", "Choose all, upcoming or family."));
        };
        Comparator<PatientSummary> order = switch (sort == null ? "last" : sort) {
            case "last" -> Comparator.comparing(ClinicalQueries::lastKey, Comparator.reverseOrder())
                    .thenComparing(ClinicalQueries::nextKey);
            case "name" -> BY_NAME;
            case "visits" -> Comparator.comparingInt(PatientSummary::visits).reversed().thenComparing(BY_NAME);
            case "next" -> Comparator.comparing(ClinicalQueries::nextKey).thenComparing(BY_NAME);
            default -> throw ApiException.invalidFields(Map.of("sort", "Choose last, name, visits or next."));
        };
        int pageSize = pageSize(size, PATIENTS_PAGE);
        Map<String, List<Visit>> people = byPerson(repo.doctorVisits(me.id(), COUNTED));
        List<Person> everyone = persons(people);
        LocalDate recentFrom = today().minusDays(RECENT_DAYS);
        int upcoming = (int) everyone.stream().filter(p -> p.summary().nextVisit() != null).count();
        int recent = (int) everyone.stream()
                .filter(p -> p.summary().lastVisit() != null && !p.summary().lastVisit().date().isBefore(recentFrom))
                .count();
        String needle = q == null ? "" : q.trim().toLowerCase(Locale.ROOT);
        List<PatientSummary> matches = everyone.stream()
                .filter(p -> shown.test(p.summary()) && (needle.isEmpty() || p.searchText().contains(needle)))
                .map(Person::summary)
                .sorted(order.thenComparing(PatientSummary::key))
                .toList();
        return new PatientPage(slice(matches, page, pageSize), page, pageSize, matches.size(), upcoming, recent);
    }

    /** One person's page: who they are, the rest of their household the doctor has seen, and their bookings. */
    public PatientDetail patient(DoctorRef me, String patientId, String memberId) {
        Map<String, List<Visit>> people = byPerson(repo.doctorVisitsOf(me.id(), patientId, COUNTED));
        String key = memberId == null ? patientId : patientId + "~" + memberId;
        List<Visit> bookings = people.get(key);
        if (bookings == null) {
            throw ApiException.notFound("Patient not found.", "मरीज़ नहीं मिला।");
        }
        Map<String, PatientSummary> household = persons(people).stream()
                .map(Person::summary)
                .collect(Collectors.toMap(PatientSummary::key, Function.identity()));
        PatientSummary person = household.get(key);
        if (person == null) {
            throw ApiException.notFound("Patient not found.", "मरीज़ नहीं मिला।");
        }
        List<String> ids = bookings.stream().map(Visit::id).toList();
        Map<String, NoteView> notes = repo.notes(ids);
        Map<String, PrescriptionView> prescriptions = repo.prescriptions(ids);
        Instant now = clock.instant();
        List<HistoryEntry> history = bookings.stream()
                .map(v -> new HistoryEntry(v.ref(), v.upcoming(now), notes.get(v.id()), prescriptions.get(v.id())))
                .toList();
        List<PatientSummary> others = household.values().stream()
                .sorted(Comparator.comparing((PatientSummary p) -> p.memberId() != null).thenComparing(BY_NAME)
                        .thenComparing(PatientSummary::key))
                .toList();
        return new PatientDetail(person, others, history);
    }

    // ---- Prescriptions --------------------------------------------------------------

    /** The prescriptions the doctor wrote, searched by patient, diagnosis, medicine or booking code. */
    public PrescriptionPage prescriptions(DoctorRef me, String q, LocalDate from, LocalDate to, int page, Integer size) {
        if (from != null && to != null && to.isBefore(from)) {
            throw ApiException.invalidFields(Map.of("to", "End date must be on or after the start date."));
        }
        int pageSize = pageSize(size, PRESCRIPTIONS_PAGE);
        List<PrescriptionView> all = repo.doctorPrescriptions(me.id());
        LocalDate recentFrom = today().minusDays(RECENT_DAYS);
        int last30 = (int) all.stream().filter(rx -> !rx.date().isBefore(recentFrom)).count();
        int patients = (int) all.stream().map(rx -> rx.patientId() + "~" + Objects.toString(rx.memberId(), "")).distinct()
                .count();
        String needle = q == null ? "" : q.trim().toLowerCase(Locale.ROOT);
        List<PrescriptionView> matches = all.stream()
                .filter(rx -> from == null || !rx.date().isBefore(from))
                .filter(rx -> to == null || !rx.date().isAfter(to))
                .filter(rx -> needle.isEmpty() || prescriptionText(rx).contains(needle))
                .toList();
        return new PrescriptionPage(slice(matches, page, pageSize), page, pageSize, matches.size(), last30, patients);
    }

    /** One prescription the doctor wrote. */
    public PrescriptionView doctorPrescription(DoctorRef me, String id) {
        return repo.doctorPrescription(me.id(), id).orElseThrow(ClinicalQueries::prescriptionNotFound);
    }

    // ---- The patient's side ---------------------------------------------------------

    /**
     * The patient's prescriptions, newest first: everyone's, the account holder's own
     * ({@code memberId=self}) or one family member's.
     */
    public List<PrescriptionView> myPrescriptions(PatientRef me, String memberId) {
        boolean self = "self".equals(memberId);
        return repo.patientPrescriptions(me.id(), self, self || memberId == null || memberId.isBlank() ? null : memberId);
    }

    public PrescriptionView myPrescription(PatientRef me, String id) {
        return repo.patientPrescription(me.id(), id).orElseThrow(ClinicalQueries::prescriptionNotFound);
    }

    /** How one of the patient's visits went: the doctor's notes (not the private note), prescription and follow-up. */
    public VisitSummaryView visitSummary(PatientRef me, String appointmentId) {
        Visit visit = repo.patientVisit(me.id(), appointmentId).orElseThrow(ConsultationService::notFound);
        PrescriptionView prescription = repo.prescription(visit.id()).orElse(null);
        LocalDate followUp = visit.followUpDate() != null ? visit.followUpDate()
                : prescription == null ? null : prescription.followUpDate();
        return new VisitSummaryView(visit.ref(), visit.doctorName(), repo.patientNote(visit.id()).orElse(null),
                prescription, followUp);
    }

    // ---- Helpers --------------------------------------------------------------------

    /** A person with the text the search looks in. */
    private record Person(PatientSummary summary, String searchText) {
    }

    /** Bookings grouped by person, each group newest first as the repository returns them. */
    private static Map<String, List<Visit>> byPerson(List<Visit> visits) {
        return visits.stream().collect(Collectors.groupingBy(Visit::personKey, LinkedHashMap::new, Collectors.toList()));
    }

    private List<Person> persons(Map<String, List<Visit>> people) {
        List<Visit> firsts = people.values().stream().map(List::getFirst).toList();
        Map<String, Owner> owners = repo.owners(firsts.stream().map(Visit::patientId).collect(Collectors.toSet()));
        Map<String, Member> members = repo.members(
                firsts.stream().map(Visit::memberId).filter(Objects::nonNull).collect(Collectors.toSet()));
        Instant now = clock.instant();
        LocalDate today = today();
        List<Person> out = new ArrayList<>();
        people.forEach((key, bookings) -> {
            Visit first = bookings.getFirst();
            Owner owner = owners.get(first.patientId());
            if (owner == null) {
                return;
            }
            List<Visit> completed = bookings.stream().filter(v -> "completed".equals(v.status())).toList();
            VisitRef last = completed.isEmpty() ? null : completed.getFirst().ref();
            VisitRef next = bookings.stream().filter(v -> v.upcoming(now)).min(Comparator.comparing(Visit::when))
                    .map(Visit::ref).orElse(null);
            PatientSummary summary;
            if (first.memberId() != null) {
                Member m = members.get(first.memberId());
                summary = new PatientSummary(key, owner.id(), first.memberId(), m == null ? first.patientName() : m.name(),
                        m == null ? null : m.gender(), m == null ? null : m.dob(), age(m == null ? null : m.dob(), today),
                        m == null ? null : m.relation(), owner.name(), m == null ? null : m.bloodGroup(),
                        m == null ? List.of() : m.allergies(), m == null ? List.of() : m.conditions(), List.of(),
                        m == null || m.phone() == null ? owner.phone() : m.phone(), owner.city(), bookings.size(),
                        completed.size(), last, next);
            } else {
                summary = new PatientSummary(key, owner.id(), null, owner.name(), owner.gender(), owner.dob(),
                        age(owner.dob(), today), null, null, owner.bloodGroup(), owner.allergies(), owner.conditions(),
                        owner.medications(), owner.phone(), owner.city(), bookings.size(), completed.size(), last, next);
            }
            List<String> words = new ArrayList<>();
            words.add(summary.name());
            words.add(Objects.toString(summary.ownerName(), ""));
            words.add(Objects.toString(summary.city(), ""));
            words.addAll(summary.conditions());
            bookings.forEach(v -> words.add(Objects.toString(v.reason(), "")));
            bookings.forEach(v -> words.add(v.code()));
            out.add(new Person(summary, String.join(" ", words).toLowerCase(Locale.ROOT)));
        });
        return out;
    }

    private static String prescriptionText(PrescriptionView rx) {
        List<String> words = new ArrayList<>();
        words.add(rx.patientName());
        words.add(rx.diagnosis());
        rx.medicines().forEach(m -> words.add(m.name()));
        words.add(rx.code());
        return String.join(" ", words).toLowerCase(Locale.ROOT);
    }

    private static String lastKey(PatientSummary p) {
        return p.lastVisit() == null ? "" : p.lastVisit().date() + " " + p.lastVisit().time();
    }

    private static String nextKey(PatientSummary p) {
        return p.nextVisit() == null ? "9999" : p.nextVisit().date() + " " + p.nextVisit().time();
    }

    private static Integer age(LocalDate dob, LocalDate today) {
        return dob == null ? null : Period.between(dob, today).getYears();
    }

    private static int pageSize(Integer size, int fallback) {
        if (size == null) {
            return fallback;
        }
        if (size < 1 || size > MAX_PAGE) {
            throw ApiException.invalidFields(Map.of("size", "Use a page size from 1 to " + MAX_PAGE + "."));
        }
        return size;
    }

    private static <T> List<T> slice(List<T> list, int page, int size) {
        if (page < 0) {
            throw ApiException.invalidFields(Map.of("page", "Pages are counted from 0."));
        }
        long start = (long) page * size;
        if (start >= list.size()) {
            return List.of();
        }
        return List.copyOf(list.subList((int) start, (int) Math.min(list.size(), start + size)));
    }

    private LocalDate today() {
        return ClinicTime.today(clock, ClinicTime.INDIA);
    }

    private static ApiException prescriptionNotFound() {
        return ApiException.notFound("Prescription not found.", "पर्चा नहीं मिला।");
    }
}

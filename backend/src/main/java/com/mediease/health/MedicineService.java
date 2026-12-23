package com.mediease.health;

import com.mediease.common.api.L10n;
import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import com.mediease.common.id.Ids;
import com.mediease.common.text.TextInputs;
import com.mediease.common.time.ClinicTime;
import com.mediease.patient.FamilyMembers;
import com.mediease.patient.PatientRef;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Medicine reminders and the dose log, following the app's rules. Medicines are kept exactly as
 * written by the doctor or entered by the patient: nothing is suggested or changed. Shown in the app only.
 */
@Service
public class MedicineService {

    /** How many days of dose marks a medicine carries in its {@code log}. */
    static final int LOG_DAYS = 90;
    static final int MAX_ADHERENCE_DAYS = 90;

    /** Morning, afternoon and night dose times for a "1-0-1" frequency, as in the app. */
    private static final List<String> SLOT_TIMES = List.of("08:00", "14:00", "21:00");
    private static final Set<String> TIMINGS = Set.of("before-food", "after-food", "with-food", "bedtime", "any");

    private final MedicineRepository medicines;
    private final FamilyMembers family;
    private final Clock clock;

    MedicineService(MedicineRepository medicines, FamilyMembers family, Clock clock) {
        this.medicines = medicines;
        this.family = family;
        this.clock = clock;
    }

    /** {@code memberId} "self" gives the account holder's own medicines. */
    @Transactional(readOnly = true)
    public List<MedicineView> list(PatientRef me, String memberId) {
        boolean self = ReminderService.SELF.equals(memberId);
        return views(medicines.list(me.id(), self, self ? null : memberId, false));
    }

    @Transactional(readOnly = true)
    public MedicineView get(PatientRef me, String id) {
        return view(require(me, id));
    }

    @Transactional
    public MedicineView create(PatientRef me, MedicineRequest in) {
        requireDates(in);
        family.requireActive(me.id(), in.memberId());
        String id = Ids.newId("med");
        medicines.insert(id, me.id(), NewSchedule.of(in, null), clock.instant());
        return get(me, id);
    }

    @Transactional
    public MedicineView update(PatientRef me, String id, MedicineRequest in) {
        Schedule current = require(me, id);
        requireDates(in);
        if (in.memberId() != null && !in.memberId().equals(current.memberId())) {
            family.requireActive(me.id(), in.memberId());
        }
        if (!medicines.update(me.id(), id, NewSchedule.of(in, current.prescriptionId()), in.version())) {
            throw new ApiException(ErrorCode.CONFLICT);
        }
        return get(me, id);
    }

    @Transactional
    public void delete(PatientRef me, String id) {
        if (!medicines.delete(me.id(), id)) {
            throw notFound();
        }
    }

    /**
     * Adds a reminder for each medicine on one of the patient's prescriptions, exactly as written:
     * dose times from the frequency ("1-0-1" is 08:00 and 21:00), every day from today for the
     * prescribed number of days. Fails with 409 while reminders from it are still active.
     */
    @Transactional
    public List<MedicineView> fromPrescription(PatientRef me, String prescriptionId) {
        PrescriptionMedicines rx = medicines.prescription(me.id(), prescriptionId)
                .orElseThrow(() -> ApiException.notFound("This prescription was not found.", "यह पर्चा नहीं मिला।"));
        if (medicines.hasActiveFrom(me.id(), rx.id())) {
            throw new ApiException(ErrorCode.CONFLICT, L10n.of(
                    "Reminders for this prescription are already on your list.",
                    "इस पर्चे के रिमाइंडर पहले से आपकी सूची में हैं।"));
        }
        LocalDate today = today();
        List<String> ids = new ArrayList<>();
        for (PrescribedMedicine m : rx.medicines() == null ? List.<PrescribedMedicine>of() : rx.medicines()) {
            String name = TextInputs.clip(m.name(), 120);
            if (name == null) {
                continue;
            }
            Integer days = m.durationDays();
            LocalDate end = days != null && days > 0 ? today.plusDays(days - 1L) : null;
            String timing = m.timing() != null && TIMINGS.contains(m.timing().trim()) ? m.timing().trim() : "any";
            NewSchedule schedule = new NewSchedule(rx.memberId(), name, TextInputs.clip(m.dosage(), 60), timing,
                    timesFor(m.frequency()), List.of(), today, end, TextInputs.clip(m.instructions(), 300), true, rx.id());
            String id = Ids.newId("med");
            medicines.insert(id, me.id(), schedule, clock.instant());
            ids.add(id);
        }
        if (ids.isEmpty()) {
            throw ApiException.invalidFields(Map.of("prescriptionId", "This prescription has no medicines to add."));
        }
        return views(ids.stream().map(id -> require(me, id)).toList());
    }

    /** Every dose of the active medicines on a day (today when none is given), earliest first. */
    @Transactional(readOnly = true)
    public List<DoseView> doses(PatientRef me, LocalDate day, String memberId) {
        LocalDate date = day == null ? today() : day;
        List<Schedule> active = active(me, memberId);
        Map<String, LoggedDose> marks = marks(medicines.logs(me.id(), date, date));
        Now now = now();
        List<DoseView> out = new ArrayList<>();
        for (Schedule s : active) {
            if (!s.appliesOn(date)) {
                continue;
            }
            for (String time : s.times()) {
                LoggedDose mark = marks.get(s.id() + ' ' + date + ' ' + time);
                out.add(new DoseView(s.id(), s.memberId(), s.medicine(), s.dosage(), s.timing(), s.instructions(),
                        date, time, mark != null ? mark.status() : now.statusOf(date, time),
                        mark != null ? mark.at() : null));
            }
        }
        out.sort(Comparator.comparing(DoseView::time).thenComparing(DoseView::medicine));
        return out;
    }

    /** The share of due doses marked taken over the last {@code days} days, today included. */
    @Transactional(readOnly = true)
    public AdherenceView adherence(PatientRef me, int days, String memberId) {
        if (days < 1 || days > MAX_ADHERENCE_DAYS) {
            throw ApiException.invalidFields(Map.of("days", "Choose between 1 and " + MAX_ADHERENCE_DAYS + " days."));
        }
        Now now = now();
        LocalDate from = now.date().minusDays(days - 1L);
        List<Schedule> active = active(me, memberId);
        Map<String, LoggedDose> marks = marks(medicines.logs(me.id(), from, now.date()));
        int taken = 0;
        int total = 0;
        for (LocalDate date = from; !date.isAfter(now.date()); date = date.plusDays(1)) {
            for (Schedule s : active) {
                if (!s.appliesOn(date)) {
                    continue;
                }
                for (String time : s.times()) {
                    LoggedDose mark = marks.get(s.id() + ' ' + date + ' ' + time);
                    String status = mark != null ? mark.status() : now.statusOf(date, time);
                    if ("upcoming".equals(status)) {
                        continue;
                    }
                    total++;
                    if ("taken".equals(status)) {
                        taken++;
                    }
                }
            }
        }
        Integer percent = total == 0 ? null : (int) Math.round(taken * 100.0 / total);
        return new AdherenceView(days, taken, total, percent);
    }

    /** Marks a scheduled dose of today or an earlier day taken or skipped, replacing an earlier mark. */
    @Transactional
    public MedicineView logDose(PatientRef me, String id, LocalDate date, String time, String status) {
        Schedule s = require(me, id);
        requireScheduled(s, date, time);
        medicines.logDose(id, date, time, status, clock.instant());
        return view(s);
    }

    /** Clears a dose mark; nothing happens when the dose was not marked. */
    @Transactional
    public void undoDose(PatientRef me, String id, LocalDate date, String time) {
        Schedule s = require(me, id);
        medicines.undoDose(s.id(), date, time);
    }

    /**
     * Dose times for a frequency such as "1-0-1", as the app works them out (morning, afternoon,
     * night), except that halves written as ½ or 1/2 count as a dose too; 08:00 when it can't.
     */
    static List<String> timesFor(String frequency) {
        if (frequency == null) {
            return List.of(SLOT_TIMES.get(0));
        }
        String[] parts = frequency.split("-");
        List<String> times = new ArrayList<>();
        if (parts.length == SLOT_TIMES.size()) {
            for (int i = 0; i < parts.length; i++) {
                if (positive(parts[i])) {
                    times.add(SLOT_TIMES.get(i));
                }
            }
        }
        return times.isEmpty() ? List.of(SLOT_TIMES.get(0)) : List.copyOf(times);
    }

    /** Any amount other than zero: 1, 2, 0.5, ½ or 1/2. */
    private static boolean positive(String part) {
        for (int i = 0; i < part.length(); i++) {
            char c = part.charAt(i);
            if ((c >= '1' && c <= '9') || "½¼¾⅓⅔".indexOf(c) >= 0) {
                return true;
            }
        }
        return false;
    }

    private void requireScheduled(Schedule s, LocalDate date, String time) {
        if (date.isAfter(today())) {
            throw ApiException.invalidFields(Map.of("date", "You can mark doses up to today."));
        }
        if (!s.appliesOn(date)) {
            throw ApiException.invalidFields(Map.of("date", "This medicine has no dose on that day."));
        }
        if (!s.times().contains(time)) {
            throw ApiException.invalidFields(Map.of("time", "This medicine has no dose at that time."));
        }
    }

    private static void requireDates(MedicineRequest in) {
        if (in.endDate() != null && in.endDate().isBefore(in.startDate())) {
            throw ApiException.invalidFields(Map.of("endDate", "The end date can't be before the start date."));
        }
    }

    private List<Schedule> active(PatientRef me, String memberId) {
        boolean self = ReminderService.SELF.equals(memberId);
        return medicines.list(me.id(), self, self ? null : memberId, true);
    }

    private Schedule require(PatientRef me, String id) {
        return medicines.find(me.id(), id).orElseThrow(MedicineService::notFound);
    }

    private MedicineView view(Schedule s) {
        return views(List.of(s)).get(0);
    }

    private List<MedicineView> views(List<Schedule> schedules) {
        Map<String, List<DoseLogView>> logs = new HashMap<>();
        LocalDate from = today().minusDays(LOG_DAYS - 1L);
        for (LoggedDose dose : medicines.logs(schedules.stream().map(Schedule::id).toList(), from)) {
            logs.computeIfAbsent(dose.medicineId(), k -> new ArrayList<>()).add(dose.view());
        }
        return schedules.stream().map(s -> s.view(List.copyOf(logs.getOrDefault(s.id(), List.of())))).toList();
    }

    private static Map<String, LoggedDose> marks(List<LoggedDose> doses) {
        return doses.stream().collect(Collectors.toMap(LoggedDose::key, d -> d, (a, b) -> b));
    }

    private LocalDate today() {
        return ClinicTime.today(clock, ClinicTime.INDIA);
    }

    private Now now() {
        LocalTime time = LocalTime.ofInstant(clock.instant(), ClinicTime.INDIA);
        return new Now(today(), HealthTimes.format(time));
    }

    private static ApiException notFound() {
        return ApiException.notFound("This medicine reminder was not found.", "यह दवा रिमाइंडर नहीं मिला।");
    }

    /** The date and "HH:mm" time in India: a dose is due once its time has come, upcoming before. */
    private record Now(LocalDate date, String time) {

        String statusOf(LocalDate day, String doseTime) {
            return day.isBefore(date) || (day.equals(date) && doseTime.compareTo(time) <= 0) ? "due" : "upcoming";
        }
    }
}

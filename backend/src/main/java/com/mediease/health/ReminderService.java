package com.mediease.health;

import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import com.mediease.common.id.Ids;
import com.mediease.common.time.ClinicTime;
import com.mediease.patient.FamilyMembers;
import com.mediease.patient.PatientRef;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Health reminders: check-ups, tests, vaccinations and the like. Shown in the app only. */
@Service
public class ReminderService {

    static final String SELF = "self";

    private final ReminderRepository reminders;
    private final FamilyMembers family;
    private final Clock clock;

    ReminderService(ReminderRepository reminders, FamilyMembers family, Clock clock) {
        this.reminders = reminders;
        this.family = family;
        this.clock = clock;
    }

    /** {@code memberId} "self" gives the account holder's own reminders. */
    @Transactional(readOnly = true)
    public List<ReminderView> list(PatientRef me, String memberId) {
        boolean self = SELF.equals(memberId);
        return reminders.list(me.id(), self, self ? null : memberId);
    }

    @Transactional(readOnly = true)
    public ReminderView get(PatientRef me, String id) {
        return require(me, id);
    }

    @Transactional
    public ReminderView create(PatientRef me, ReminderRequest in) {
        requireNotPast(in.date());
        family.requireActive(me.id(), in.memberId());
        String id = Ids.newId("rm");
        reminders.insert(id, me.id(), in, clock.instant());
        return require(me, id);
    }

    /** A changed date may not be in the past; an overdue reminder can keep its date. */
    @Transactional
    public ReminderView update(PatientRef me, String id, ReminderRequest in) {
        ReminderView current = require(me, id);
        if (!in.date().equals(current.date())) {
            requireNotPast(in.date());
        }
        if (in.memberId() != null && !in.memberId().equals(current.memberId())) {
            family.requireActive(me.id(), in.memberId());
        }
        if (!reminders.update(me.id(), id, in)) {
            throw new ApiException(ErrorCode.CONFLICT);
        }
        return require(me, id);
    }

    @Transactional
    public void delete(PatientRef me, String id) {
        if (!reminders.delete(me.id(), id)) {
            throw notFound();
        }
    }

    /** Marks it done; a repeating reminder moves to its next date instead, as in the app. */
    @Transactional
    public ReminderView complete(PatientRef me, String id) {
        ReminderView current = require(me, id);
        if (!current.done()) {
            switch (current.repeat()) {
                case "weekly" -> reminders.setState(id, current.date().plusWeeks(1), false);
                case "monthly" -> reminders.setState(id, current.date().plusMonths(1), false);
                case "yearly" -> reminders.setState(id, current.date().plusYears(1), false);
                default -> reminders.setState(id, current.date(), true);
            }
        }
        return require(me, id);
    }

    @Transactional
    public ReminderView reopen(PatientRef me, String id) {
        ReminderView current = require(me, id);
        if (current.done()) {
            reminders.setState(id, current.date(), false);
        }
        return require(me, id);
    }

    private ReminderView require(PatientRef me, String id) {
        return reminders.find(me.id(), id).orElseThrow(ReminderService::notFound);
    }

    private void requireNotPast(LocalDate date) {
        if (date.isBefore(ClinicTime.today(clock, ClinicTime.INDIA))) {
            throw ApiException.invalidFields(Map.of("date", "Pick today or a later date."));
        }
    }

    private static ApiException notFound() {
        return ApiException.notFound("This reminder was not found.", "यह रिमाइंडर नहीं मिला।");
    }
}

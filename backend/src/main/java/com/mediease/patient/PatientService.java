package com.mediease.patient;

import com.mediease.activity.ActivityLog;
import com.mediease.common.api.L10n;
import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import com.mediease.common.id.Ids;
import java.time.Clock;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The patient's own profile and the family members they book and keep records for. */
@Service
public class PatientService {

    /** Most family members one account can have at a time. */
    static final int MAX_FAMILY_MEMBERS = 20;

    private static final L10n EMAIL_IN_USE =
            L10n.of("Another account already uses this email.", "यह ईमेल किसी और खाते में है।");
    private static final L10n FAMILY_FULL = L10n.of(
            "You can add up to " + MAX_FAMILY_MEMBERS + " family members. Remove one to add another.",
            "आप ज़्यादा से ज़्यादा " + MAX_FAMILY_MEMBERS + " परिवार सदस्य जोड़ सकते हैं। नया जोड़ने के लिए किसी को हटाएँ।");

    private final PatientRepository patients;
    private final ActivityLog activity;
    private final Clock clock;

    PatientService(PatientRepository patients, ActivityLog activity, Clock clock) {
        this.patients = patients;
        this.activity = activity;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public ProfileView profile(PatientRef me) {
        return patients.profile(me.id());
    }

    /** Replaces the profile and copies name, email and mobile number to the account. */
    @Transactional
    public ProfileView updateProfile(PatientRef me, ProfileRequest in) {
        Fields.requirePlausibleDob(in.dob(), clock);
        if (patients.emailUsedByOther(in.email(), me.userId())) {
            throw new ApiException(ErrorCode.EMAIL_TAKEN, EMAIL_IN_USE);
        }
        if (!patients.updateProfile(me.id(), in)) {
            throw new ApiException(ErrorCode.CONFLICT);
        }
        // A racing change to the same email fails here on ux_users_email, which also maps to email-taken.
        patients.updateAccount(me.userId(), in.name(), in.email(), in.phone());
        activity.record(new ActivityLog.Actor(me.userId(), in.name(), "patient"), "profile.updated", in.name());
        return patients.profile(me.id());
    }

    @Transactional(readOnly = true)
    public List<FamilyMemberView> family(PatientRef me) {
        return patients.activeMembers(me.id());
    }

    @Transactional(readOnly = true)
    public FamilyMemberView member(PatientRef me, String id) {
        return patients.activeMember(me.id(), id).orElseThrow(PatientService::memberNotFound);
    }

    @Transactional
    public FamilyMemberView addMember(PatientRef me, FamilyMemberRequest in) {
        Fields.requirePlausibleDob(in.dob(), clock);
        patients.lock(me.id());
        if (patients.countActiveMembers(me.id()) >= MAX_FAMILY_MEMBERS) {
            throw new ApiException(ErrorCode.VALIDATION_FAILED, FAMILY_FULL);
        }
        String id = Ids.newId("f");
        patients.insertMember(id, me.id(), in, clock.instant());
        activity.record(me.actor(), "family.added", in.name());
        return patients.activeMember(me.id(), id).orElseThrow();
    }

    @Transactional
    public FamilyMemberView updateMember(PatientRef me, String id, FamilyMemberRequest in) {
        Fields.requirePlausibleDob(in.dob(), clock);
        if (!patients.updateMember(me.id(), id, in)) {
            patients.activeMember(me.id(), id).orElseThrow(PatientService::memberNotFound);
            throw new ApiException(ErrorCode.CONFLICT);
        }
        return patients.activeMember(me.id(), id).orElseThrow();
    }

    /**
     * Takes the member off the family list. Their past appointments, records, reminders and
     * medicines stay on the account, as in the app; new ones can no longer name them.
     */
    @Transactional
    public void removeMember(PatientRef me, String id) {
        String name = patients.removeMember(me.id(), id, clock.instant()).orElseThrow(PatientService::memberNotFound);
        activity.record(me.actor(), "family.removed", name);
    }

    private static ApiException memberNotFound() {
        return ApiException.notFound("This family member was not found.", "यह परिवार सदस्य नहीं मिला।");
    }
}

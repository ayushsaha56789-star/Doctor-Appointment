package com.mediease.admin;

import com.mediease.patient.FamilyMemberView;
import com.mediease.patient.ProfileView;
import java.util.List;

/**
 * One patient, for the admin detail panel.
 *
 * @param accountStatus their sign-in account: {@code active} or {@code suspended}
 * @param recent        their 5 latest appointments by visit date
 */
public record AdminPatientDetail(ProfileView profile, String accountStatus, Visits visits,
                                 List<FamilyMemberView> family, List<AdminAppointment> recent) {

    /**
     * @param upcoming  pending or confirmed
     * @param cancelled cancelled or declined
     */
    public record Visits(int all, int upcoming, int completed, int cancelled, int noShow) {
    }
}

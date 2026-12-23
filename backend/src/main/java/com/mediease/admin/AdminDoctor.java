package com.mediease.admin;

import com.mediease.availability.TimeRange;
import com.mediease.common.api.L10n;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * A doctor as the admin edit page shows it: the profile, the sign-in it belongs to and how many
 * appointments it has had.
 *
 * @param accountStatus the sign-in's status, active or suspended
 * @param status        active (bookable), pending (waiting for approval) or inactive
 * @param appointments  every appointment ever booked with the doctor
 */
record AdminDoctor(
        String id,
        String userId,
        String name,
        String email,
        String phone,
        String accountStatus,
        String gender,
        String specializationId,
        L10n specialization,
        String hospitalId,
        String hospitalName,
        String hospitalCity,
        String subSpecialty,
        List<String> qualifications,
        String registrationNo,
        int experienceYears,
        List<String> languages,
        int fee,
        Integer videoFee,
        List<String> modes,
        double rating,
        int reviewCount,
        int patientsServed,
        L10n bio,
        List<String> expertise,
        List<String> services,
        Map<String, List<TimeRange>> schedule,
        int slotMinutes,
        boolean instantBooking,
        boolean acceptingNewPatients,
        boolean featured,
        String status,
        LocalDate joinedAt,
        DoctorPortrait portrait,
        int appointments,
        long version) {
}

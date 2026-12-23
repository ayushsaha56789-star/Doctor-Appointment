package com.mediease.admin;

import com.mediease.schedule.HoursRange;
import java.util.List;
import java.util.Map;

/**
 * The admin's doctor form, as the app's add and edit doctor page sends it. Every field is checked
 * by {@link DoctorForms}, which reports problems under these field names.
 *
 * @param name           5 to 60 characters; "Dr. " is put in front if it is not there
 * @param qualifications such as ["MBBS", "MD"]; together at most 120 characters
 * @param registrationNo 6 to 30 letters, digits and dashes, starting with a letter or digit; stored in capitals
 * @param videoFee       used only when the doctor offers video; the in-person fee when left out
 * @param bioHi          the English bio is used when left out
 * @param schedule       weekly hours, as on the doctor's availability page; at least one day
 * @param slotMinutes    15, 20 or 30
 */
record DoctorForm(
        String name,
        String gender,
        String specializationId,
        String hospitalId,
        String subSpecialty,
        List<String> qualifications,
        String registrationNo,
        Integer experienceYears,
        List<String> languages,
        Integer fee,
        Integer videoFee,
        List<String> modes,
        String bioEn,
        String bioHi,
        List<String> expertise,
        List<String> services,
        Map<String, List<HoursRange>> schedule,
        Integer slotMinutes,
        Boolean instantBooking,
        Boolean acceptingNewPatients,
        Boolean featured,
        DoctorPortrait portrait) {
}

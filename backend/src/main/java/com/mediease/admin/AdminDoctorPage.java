package com.mediease.admin;

import com.mediease.common.api.L10n;
import java.time.LocalDate;
import java.util.List;

/**
 * One page of the admin doctors list.
 *
 * @param total    doctors matching the filters
 * @param statuses every doctor, by status, for the filter chips
 */
record AdminDoctorPage(List<Item> items, int page, int size, int total, Statuses statuses) {

    /** A row of the list. */
    record Item(String id, String name, String gender, String specializationId, L10n specialization,
                String subSpecialty, String hospitalName, String city, String registrationNo, int experienceYears, int fee,
                Integer videoFee, List<String> modes, double rating, int reviewCount, String status,
                LocalDate joinedAt, boolean featured, DoctorPortrait portrait, int appointments) {
    }

    record Statuses(int all, int active, int pending, int inactive) {
    }
}

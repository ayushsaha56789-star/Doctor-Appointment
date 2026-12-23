package com.mediease.admin;

import com.mediease.common.api.L10n;
import java.util.List;

/**
 * A specialization as the admin page lists it, hidden ones included.
 *
 * @param active        shown to patients
 * @param activeDoctors bookable doctors with this specialization
 * @param doctors       every doctor with it, whatever their status
 */
record AdminSpecialization(String id, L10n name, L10n specialist, L10n description, String icon, String tone,
                           List<L10n> commonConcerns, boolean active, int sortOrder, int activeDoctors, int doctors,
                           long version) {
}

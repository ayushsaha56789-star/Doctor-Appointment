package com.mediease.admin;

/**
 * A specialization as the admin form sends it. The common concerns are not edited here: a new
 * specialization has none and an edit keeps them.
 *
 * @param nameEn       at most 60 characters, and not the name of another specialization
 * @param specialistEn such as "Cardiologist"; the name when left out
 * @param descEn       at most 280 characters
 * @param icon         one of the app's specialization icons, such as stethoscope or heart-pulse
 * @param tone         teal, green, blue, amber, red, purple, pink or navy
 * @param active       shown to patients (default: yes)
 * @param version      for an edit: the version loaded; when given and it changed since, the edit is refused
 */
record SpecializationRequest(String nameEn, String nameHi, String specialistEn, String specialistHi, String descEn,
                             String descHi, String icon, String tone, Boolean active, Long version) {
}

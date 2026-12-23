package com.mediease.health;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

/**
 * One medicine on a prescription ({@code prescriptions.medicines}), as the doctor wrote it.
 *
 * @param frequency doses in the morning, afternoon and night, e.g. "1-0-1"
 */
@JsonIgnoreProperties(ignoreUnknown = true)
record PrescribedMedicine(String name, String dosage, String frequency, String timing, Integer durationDays,
                          String instructions) {
}

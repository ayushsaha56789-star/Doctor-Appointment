package com.mediease.clinical;

import java.util.List;

/**
 * One page of the doctor's patients.
 *
 * @param page     counted from 0
 * @param total    people matching the search and filter
 * @param upcoming people with a visit coming up, whatever the search
 * @param recent   people seen in the last 30 days, whatever the search
 */
public record PatientPage(List<PatientSummary> items, int page, int size, int total, int upcoming, int recent) {
}

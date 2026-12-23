package com.mediease.clinical;

import java.util.List;

/**
 * A person's page for the doctor.
 *
 * @param household the people of the same account the doctor has seen, the account holder first
 * @param history   every booking with the doctor, newest first
 */
public record PatientDetail(PatientSummary person, List<PatientSummary> household, List<HistoryEntry> history) {
}

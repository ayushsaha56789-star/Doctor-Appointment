package com.mediease.clinical;

import java.time.LocalDate;
import java.util.List;

/**
 * A prescription written in the app, with the booking's code and the doctor's and hospital's
 * names for printing. Medicines are exactly as the doctor wrote them.
 *
 * @param date         the day it was first written (India time)
 * @param followUpDate the follow-up suggested on it; the visit's own follow-up date may have moved since
 */
public record PrescriptionView(String id, String appointmentId, String code, String doctorId, String doctorName,
                               String hospitalId, String hospitalName, String patientId, String memberId,
                               String patientName, LocalDate date, String diagnosis, List<Medicine> medicines,
                               List<String> advice, List<String> tests, LocalDate followUpDate, String notes,
                               long version) {
}

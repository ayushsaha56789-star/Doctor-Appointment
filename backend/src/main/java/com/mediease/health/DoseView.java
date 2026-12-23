package com.mediease.health;

import java.time.Instant;
import java.time.LocalDate;

/**
 * One scheduled dose on a day.
 *
 * @param status taken or skipped when marked; otherwise due once its time has come (India time), else upcoming
 * @param at     when it was marked, if it was
 */
public record DoseView(String medicineId, String memberId, String medicine, String dosage, String timing,
                       String instructions, LocalDate date, String time, String status, Instant at) {
}

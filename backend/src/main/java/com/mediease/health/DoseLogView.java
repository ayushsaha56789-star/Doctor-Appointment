package com.mediease.health;

import java.time.Instant;
import java.time.LocalDate;

/** A dose marked taken or skipped. */
public record DoseLogView(LocalDate date, String time, String status, Instant at) {
}

package com.mediease.common.time;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;

/**
 * Wall-clock helpers. Appointment dates and times are local to the hospital
 * ({@code hospitals.time_zone}); instants are UTC. Every seeded hospital is in India.
 */
public final class ClinicTime {

    /** The zone of every seeded hospital, and the default for new ones. */
    public static final ZoneId INDIA = ZoneId.of("Asia/Kolkata");

    private ClinicTime() {
    }

    public static LocalDate today(Clock clock, ZoneId zone) {
        return LocalDate.ofInstant(clock.instant(), zone);
    }

    /** The instant a wall-clock date and time happen in a zone. */
    public static Instant at(LocalDate date, LocalTime time, ZoneId zone) {
        return date.atTime(time).atZone(zone).toInstant();
    }
}

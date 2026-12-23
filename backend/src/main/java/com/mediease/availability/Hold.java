package com.mediease.availability;

import java.time.Instant;

/** Time a pending or confirmed appointment holds on a doctor's calendar: {@code [start, end)}. */
public record Hold(String appointmentId, Instant start, Instant end) {

    boolean overlaps(Instant otherStart, Instant otherEnd) {
        return start.isBefore(otherEnd) && end.isAfter(otherStart);
    }
}

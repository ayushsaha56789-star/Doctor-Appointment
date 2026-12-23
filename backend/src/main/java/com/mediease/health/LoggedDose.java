package com.mediease.health;

import java.time.Instant;
import java.time.LocalDate;

/** A dose log row with the medicine it belongs to. */
record LoggedDose(String medicineId, LocalDate date, String time, String status, Instant at) {

    String key() {
        return medicineId + ' ' + date + ' ' + time;
    }

    DoseLogView view() {
        return new DoseLogView(date, time, status, at);
    }
}

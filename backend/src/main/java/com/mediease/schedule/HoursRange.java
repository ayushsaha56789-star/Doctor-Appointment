package com.mediease.schedule;

/** Working hours within one day as sent: {@code HH:mm} from {@code 00:00}, up to {@code 24:00} for the end. */
public record HoursRange(String start, String end) {

    public HoursRange {
        start = start == null ? null : start.trim();
        end = end == null ? null : end.trim();
    }
}

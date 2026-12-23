package com.mediease.availability;

/** Working hours within one day, as wall-clock {@code HH:mm} in the hospital's time zone. */
public record TimeRange(String start, String end) {
}

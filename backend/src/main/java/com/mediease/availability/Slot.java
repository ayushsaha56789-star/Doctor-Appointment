package com.mediease.availability;

import java.time.LocalDate;

/**
 * One bookable start time, the same shape as the prototype's {@code Slot}.
 *
 * @param time    wall-clock {@code HH:mm} in the hospital's time zone
 * @param period  {@code morning} (before 12:00), {@code afternoon} (before 17:00) or {@code evening}
 * @param reason  why it is not available: {@code booked} or {@code past}; absent when available
 */
public record Slot(LocalDate date, String time, String period, boolean available, String reason) {
}

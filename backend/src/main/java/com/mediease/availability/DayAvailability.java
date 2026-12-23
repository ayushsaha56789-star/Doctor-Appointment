package com.mediease.availability;

import java.time.LocalDate;

/** A calendar day: whether the doctor works then, and how many slots are still free. */
public record DayAvailability(LocalDate date, boolean working, int free) {
}

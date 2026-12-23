package com.mediease.schedule;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * The doctor's hours and booking settings, all replaced at once.
 *
 * @param schedule     ranges by day ({@code mon} to {@code sun}); a day left out or empty is a day off
 * @param slotMinutes  15, 20 or 30
 * @param blockedDates days off; past ones are dropped
 * @param version      the version read, to refuse a save over a newer one; leave out to save anyway
 */
public record ScheduleRequest(
        @NotNull(message = "Send the weekly hours.") Map<String, List<HoursRange>> schedule,
        @NotNull(message = "Choose the slot length.") Integer slotMinutes,
        @Size(max = 500, message = "Use at most 500 days off.") List<LocalDate> blockedDates,
        @NotNull(message = "Choose whether bookings confirm instantly.") Boolean instantBooking,
        @NotNull(message = "Choose whether you take new patients.") Boolean acceptingNewPatients,
        Long version) {

    public ScheduleRequest {
        blockedDates = blockedDates == null ? List.of() : blockedDates;
    }
}

package com.mediease.schedule;

import com.mediease.availability.TimeRange;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * The doctor's hours and booking settings.
 *
 * @param schedule     ranges by day, in calendar order; days off are left out
 * @param blockedDates days off from today on, in order
 * @param leave        those days off as runs of consecutive days, with the bookings still on them
 */
public record ScheduleView(Map<String, List<TimeRange>> schedule, int slotMinutes, List<LocalDate> blockedDates,
                           boolean instantBooking, boolean acceptingNewPatients, List<LeaveRun> leave, long version) {
}

package com.mediease.availability;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * What decides when a doctor can be booked: weekly hours keyed {@code mon} to {@code sun} (a
 * missing or empty day is a day off; days keep their order), the slot length, leave dates and the
 * hospital's time zone.
 */
public record DoctorCalendar(String doctorId, Map<String, List<TimeRange>> schedule, int slotMinutes,
                             Set<LocalDate> blockedDates, ZoneId zone) {

    public DoctorCalendar {
        schedule = Collections.unmodifiableMap(new LinkedHashMap<>(schedule));
        blockedDates = Set.copyOf(blockedDates);
    }
}

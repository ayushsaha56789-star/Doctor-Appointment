package com.mediease.health;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** Clock times as "HH:mm" and week days as the app's day keys (sun..sat). */
final class HealthTimes {

    static final String TIME_PATTERN = "([01]\\d|2[0-3]):[0-5]\\d";
    static final String TIME_MESSAGE = "Use a 24-hour time such as 08:00.";
    static final String DAY_PATTERN = "sun|mon|tue|wed|thu|fri|sat";
    static final String DAY_MESSAGE = "Use day keys sun, mon, tue, wed, thu, fri or sat.";

    /** Week order, as the app lists days. */
    static final List<String> DAY_KEYS = List.of("sun", "mon", "tue", "wed", "thu", "fri", "sat");

    private static final DateTimeFormatter HH_MM = DateTimeFormatter.ofPattern("HH:mm");

    private HealthTimes() {
    }

    static String format(LocalTime time) {
        return time == null ? null : time.format(HH_MM);
    }

    static LocalTime parse(String hhmm) {
        return hhmm == null ? null : LocalTime.parse(hhmm, HH_MM);
    }

    static String dayKey(LocalDate date) {
        DayOfWeek day = date.getDayOfWeek();
        return DAY_KEYS.get(day.getValue() % 7);
    }

    /** Times trimmed, without repeats, earliest first. Values that are not times are kept for validation to report. */
    static List<String> times(List<String> values) {
        if (values == null) {
            return null;
        }
        Set<String> unique = new LinkedHashSet<>();
        for (String value : values) {
            if (value != null && !value.isBlank()) {
                unique.add(value.trim());
            }
        }
        List<String> out = new ArrayList<>(unique);
        out.sort(null);
        return List.copyOf(out);
    }

    /** Day keys lower-cased, without repeats, in week order; all seven days become none (every day). */
    static List<String> days(List<String> values) {
        if (values == null) {
            return List.of();
        }
        Set<String> unique = new LinkedHashSet<>();
        for (String value : values) {
            if (value != null && !value.isBlank()) {
                unique.add(value.trim().toLowerCase(Locale.ROOT));
            }
        }
        if (unique.containsAll(DAY_KEYS) && unique.size() == DAY_KEYS.size()) {
            return List.of();
        }
        List<String> out = new ArrayList<>(unique);
        out.sort((a, b) -> Integer.compare(order(a), order(b)));
        return List.copyOf(out);
    }

    private static int order(String day) {
        int index = DAY_KEYS.indexOf(day);
        return index < 0 ? DAY_KEYS.size() : index;
    }
}

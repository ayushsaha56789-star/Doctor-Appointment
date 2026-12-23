package com.mediease.appointment;

import com.mediease.common.api.L10n;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

/**
 * Dates and times in notification text, written the way the app writes them
 * ({@code slotText} and {@code formatTime12} in the prototype): "Fri, 18 Dec · 10:30 AM" and
 * "शुक्र, 18 दिस॰ · सुबह 10:30".
 */
final class SlotText {

    private static final DateTimeFormatter EN = DateTimeFormatter.ofPattern("EEE, d MMM", Locale.forLanguageTag("en-IN"));
    private static final DateTimeFormatter HI = DateTimeFormatter.ofPattern("EEE, d MMM", Locale.forLanguageTag("hi-IN"));

    private SlotText() {
    }

    static L10n of(LocalDate date, LocalTime time) {
        return L10n.of(EN.format(date) + " · " + time12(time, false), HI.format(date) + " · " + time12(time, true));
    }

    /** "10:30 AM", or in Hindi the part of the day first: "सुबह 10:30". */
    static String time12(LocalTime time, boolean hindi) {
        int h = time.getHour();
        String clock = (h % 12 == 0 ? 12 : h % 12) + ":" + String.format(Locale.ROOT, "%02d", time.getMinute());
        if (!hindi) {
            return clock + (h < 12 ? " AM" : " PM");
        }
        String part = h >= 4 && h < 12 ? "सुबह" : h >= 12 && h < 16 ? "दोपहर" : h >= 16 && h < 20 ? "शाम" : "रात";
        return part + " " + clock;
    }

    /** "₹749". */
    static String rupees(int amount) {
        return "₹" + amount;
    }
}

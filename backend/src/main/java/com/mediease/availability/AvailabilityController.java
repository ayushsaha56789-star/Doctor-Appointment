package com.mediease.availability;

import com.mediease.policy.Policies;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.time.LocalDate;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Public availability of a doctor. Dates are {@code YYYY-MM-DD} and times {@code HH:mm}, both in
 * the hospital's time zone. Answers change as people book, so they are not cached.
 */
@RestController
@RequestMapping("/api/doctors/{id}")
class AvailabilityController {

    private final AvailabilityService availability;

    AvailabilityController(AvailabilityService availability) {
        this.availability = availability;
    }

    /** Every slot on one day, free or not. The day must be within the booking window. */
    @GetMapping("/slots")
    List<Slot> slots(@PathVariable String id,
                     @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return availability.slots(id, date);
    }

    /** Working days and free-slot counts from {@code from} (default today), up to the end of the window. */
    @GetMapping("/availability")
    List<DayAvailability> calendar(@PathVariable String id,
                                   @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                   @RequestParam(defaultValue = "" + Policies.SLOT_SEARCH_DAYS) @Min(1) @Max(Policies.SLOT_SEARCH_DAYS) int days) {
        return availability.availability(id, from, days);
    }

    /** The next free slots (default 3). */
    @GetMapping("/next-slots")
    List<Slot> nextSlots(@PathVariable String id,
                         @RequestParam(defaultValue = "3") @Min(1) @Max(10) int count) {
        return availability.nextSlots(id, count);
    }
}

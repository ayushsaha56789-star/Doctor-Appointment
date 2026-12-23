package com.mediease.availability;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.mediease.common.time.ClinicTime;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

class SlotEngineTest {

    /** A Monday. */
    private static final LocalDate MONDAY = LocalDate.of(2027, 1, 4);
    private static final LocalDate TUESDAY = MONDAY.plusDays(1);
    private static final LocalDate WEDNESDAY = MONDAY.plusDays(2);

    /** Monday 09:00–10:00 and 16:30–17:40, Tuesday 11:30–12:30, Wednesday on leave, no other days. */
    private static DoctorCalendar calendar(int slotMinutes) {
        return new DoctorCalendar("d1", Map.of(
                "mon", List.of(new TimeRange("16:30", "17:40"), new TimeRange("09:00", "10:00")),
                "tue", List.of(new TimeRange("11:30", "12:30")),
                "wed", List.of(new TimeRange("09:00", "13:00"))),
                slotMinutes, Set.of(WEDNESDAY), ClinicTime.INDIA);
    }

    /** Monday 06:00 in India: every slot of the week is still ahead. */
    private static final Instant EARLY = at(MONDAY, "06:00");

    @Test
    void slotsStepThroughEachRangeWhileTheWholeSlotFits() {
        assertThat(times(SlotEngine.grid(calendar(20), MONDAY)))
                .containsExactly("09:00", "09:20", "09:40", "16:30", "16:50", "17:10");
        assertThat(times(SlotEngine.grid(calendar(30), MONDAY))).containsExactly("09:00", "09:30", "16:30", "17:00");
        assertThat(times(SlotEngine.grid(calendar(15), TUESDAY))).containsExactly("11:30", "11:45", "12:00", "12:15");
    }

    @Test
    void daysOffAndLeaveHaveNoSlots() {
        assertThat(SlotEngine.grid(calendar(15), WEDNESDAY)).isEmpty();
        assertThat(SlotEngine.grid(calendar(15), MONDAY.plusDays(3))).isEmpty();
        assertThat(SlotEngine.availability(calendar(15), MONDAY, 4, List.of(), EARLY)).containsExactly(
                new DayAvailability(MONDAY, true, 8),
                new DayAvailability(TUESDAY, true, 4),
                new DayAvailability(WEDNESDAY, false, 0),
                new DayAvailability(MONDAY.plusDays(3), false, 0));
    }

    @Test
    void periodsFollowTheApp() {
        assertThat(SlotEngine.periodOf(LocalTime.of(11, 59))).isEqualTo("morning");
        assertThat(SlotEngine.periodOf(LocalTime.of(12, 0))).isEqualTo("afternoon");
        assertThat(SlotEngine.periodOf(LocalTime.of(16, 59))).isEqualTo("afternoon");
        assertThat(SlotEngine.periodOf(LocalTime.of(17, 0))).isEqualTo("evening");
        assertThat(SlotEngine.slots(calendar(15), TUESDAY, List.of(), EARLY, null))
                .extracting(Slot::period).containsExactly("morning", "morning", "afternoon", "afternoon");
    }

    @Test
    void anOverlappingAppointmentBooksEverySlotItTouches() {
        // A 30-minute appointment from 09:10 overlaps the 15-minute slots at 09:00, 09:15 and 09:30.
        Hold hold = new Hold("a1", at(MONDAY, "09:10"), at(MONDAY, "09:40"));
        List<Slot> slots = SlotEngine.slots(calendar(15), MONDAY, List.of(hold), EARLY, null);

        assertThat(slots.subList(0, 4)).containsExactly(
                new Slot(MONDAY, "09:00", "morning", false, "booked"),
                new Slot(MONDAY, "09:15", "morning", false, "booked"),
                new Slot(MONDAY, "09:30", "morning", false, "booked"),
                new Slot(MONDAY, "09:45", "morning", true, null));
    }

    @Test
    void anAppointmentEndingAtASlotsStartDoesNotBookIt() {
        Hold hold = new Hold("a1", at(MONDAY, "08:30"), at(MONDAY, "09:00"));
        assertThat(SlotEngine.slots(calendar(15), MONDAY, List.of(hold), EARLY, null).getFirst().available()).isTrue();
    }

    @Test
    void theAppointmentBeingRescheduledDoesNotBlockItsOwnSlot() {
        Hold own = new Hold("a1", at(MONDAY, "09:00"), at(MONDAY, "09:15"));
        Hold other = new Hold("a2", at(MONDAY, "09:15"), at(MONDAY, "09:30"));
        List<Slot> slots = SlotEngine.slots(calendar(15), MONDAY, List.of(own, other), EARLY, "a1");

        assertThat(slots.get(0).available()).isTrue();
        assertThat(slots.get(1).reason()).isEqualTo("booked");
    }

    @Test
    void slotsStartingWithinTheLeadTimeArePast() {
        // At 09:16, 09:30 is 14 minutes away (too soon) and 09:45 is 29 minutes away.
        List<Slot> slots = SlotEngine.slots(calendar(15), MONDAY, List.of(), at(MONDAY, "09:16"), null);
        assertThat(slots.subList(0, 4)).extracting(Slot::reason).containsExactly("past", "past", "past", null);

        // Exactly 15 minutes ahead is still bookable.
        assertThat(SlotEngine.slots(calendar(15), MONDAY, List.of(), at(MONDAY, "09:30"), null).get(3).available())
                .isTrue();
    }

    @Test
    void bookedWinsOverPast() {
        Hold hold = new Hold("a1", at(MONDAY, "09:00"), at(MONDAY, "09:15"));
        Slot first = SlotEngine.slots(calendar(15), MONDAY, List.of(hold), at(MONDAY, "12:00"), null).getFirst();
        assertThat(first.reason()).isEqualTo("booked");
    }

    @Test
    void nextSlotsSkipTakenTimesAndCrossDays() {
        Instant evening = at(MONDAY, "17:00");
        Hold hold = new Hold("a1", at(TUESDAY, "11:30"), at(TUESDAY, "11:45"));
        // Monday 17:15 is the last slot that is not too soon; Tuesday 11:30 is booked.
        assertThat(SlotEngine.nextSlots(calendar(15), MONDAY, 7, 3, List.of(hold), evening))
                .extracting(s -> s.date() + " " + s.time())
                .containsExactly(MONDAY + " 17:15", TUESDAY + " 11:45", TUESDAY + " 12:00");
        assertThat(SlotEngine.nextSlot(calendar(15), WEDNESDAY, 5, List.of(), evening)).isEmpty();
    }

    @Test
    void timesAreWallClockInTheHospitalZone() {
        // 09:00 in India is 03:30 UTC.
        Instant justBefore = Instant.parse("2027-01-04T03:14:59Z");
        Instant justAfter = Instant.parse("2027-01-04T03:15:01Z");
        assertThat(SlotEngine.slots(calendar(15), MONDAY, List.of(), justBefore, null).getFirst().available()).isTrue();
        assertThat(SlotEngine.slots(calendar(15), MONDAY, List.of(), justAfter, null).getFirst().available()).isFalse();
    }

    @Test
    void dayKeysRunMondayToSunday() {
        assertThat(SlotEngine.dayKey(MONDAY)).isEqualTo("mon");
        assertThat(SlotEngine.dayKey(MONDAY.plusDays(6))).isEqualTo("sun");
        assertThat(SlotEngine.minutes("24:00")).isEqualTo(1440);
        assertThatThrownBy(() -> SlotEngine.minutes("9")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> SlotEngine.minutes("25:00")).isInstanceOf(IllegalArgumentException.class);
    }

    private static Instant at(LocalDate date, String time) {
        return ClinicTime.at(date, LocalTime.parse(time), ClinicTime.INDIA);
    }

    private static List<String> times(List<LocalTime> grid) {
        return grid.stream().map(LocalTime::toString).toList();
    }
}

package com.mediease.clinical;

import java.time.LocalDate;

/**
 * One visit on the doctor's follow-ups page.
 *
 * @param state   {@code upcoming} or {@code overdue} (a follow-up is suggested, not booked yet), {@code booked}
 *                (a live booking follows the visit up) or {@code unset} (a recent completed visit with no follow-up)
 * @param due     the suggested date; absent when none was suggested
 * @param days    days from today until {@code due}, negative when it has passed; absent without {@code due}
 * @param origin  the visit to follow up
 * @param booking the earliest live booking that follows it up; absent unless {@code booked}
 */
public record FollowUpRow(String state, LocalDate due, Integer days, VisitRef origin, VisitRef booking) {
}

package com.mediease.clinical;

import java.util.List;

/** The doctor's follow-ups, with how many there are in each state whatever the filter. */
public record FollowUpList(List<FollowUpRow> items, Counts counts) {

    public record Counts(int upcoming, int overdue, int booked, int unset) {
    }
}

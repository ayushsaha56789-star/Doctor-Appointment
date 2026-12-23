package com.mediease.admin;

import java.util.List;

/**
 * A page of the activity log, newest first.
 *
 * @param levels how many entries of each level match the other filters (the level chips)
 */
public record AdminActivityPage(List<AdminActivity> items, int page, int size, int total, Levels levels) {

    public record Levels(int info, int warning, int critical) {
    }
}

package com.mediease.health;

/**
 * How many of the doses whose time has come in the last {@code days} days (today included) were
 * marked taken. Doses still to come today are not counted; paused medicines are left out, as in the app.
 *
 * @param total   doses whose time has come, marked or not
 * @param percent taken out of total, rounded (0-100); none when no dose was due
 */
public record AdherenceView(int days, int taken, int total, Integer percent) {
}

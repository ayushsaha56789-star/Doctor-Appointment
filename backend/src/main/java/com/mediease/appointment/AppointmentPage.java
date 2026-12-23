package com.mediease.appointment;

import java.util.List;

/** One page of appointments; {@code page} counts from 0 and {@code total} counts every match. */
public record AppointmentPage(List<AppointmentView> items, int page, int size, int total) {
}

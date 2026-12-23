package com.mediease.clinical;

import java.util.List;

/**
 * One page of the prescriptions the doctor wrote, newest first.
 *
 * @param page     counted from 0
 * @param total    prescriptions matching the search and dates
 * @param last30   prescriptions written in the last 30 days, whatever the search
 * @param patients people the doctor has written for, whatever the search
 */
public record PrescriptionPage(List<PrescriptionView> items, int page, int size, int total, int last30, int patients) {
}

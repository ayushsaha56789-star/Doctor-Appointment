package com.mediease.admin;

import java.util.List;

/**
 * A page of patients, newest first.
 *
 * @param statuses how many patients are active and inactive, whatever the filters
 * @param cities   every city patients gave, for the city filter
 */
public record AdminPatientPage(List<AdminPatient> items, int page, int size, int total, Statuses statuses,
                               List<String> cities) {

    public record Statuses(int all, int active, int inactive) {
    }
}

package com.mediease.patient;

import com.mediease.activity.ActivityLog.Actor;

/**
 * The signed-in patient: their patient id, account id and name.
 *
 * @param id     the patient id ({@code patients.id}), which owns family members, records and reminders
 * @param userId the account id ({@code users.id}), the access token's subject
 */
public record PatientRef(String id, String userId, String name) {

    /** The patient as the activity log names them. */
    public Actor actor() {
        return new Actor(userId, name, "patient");
    }
}

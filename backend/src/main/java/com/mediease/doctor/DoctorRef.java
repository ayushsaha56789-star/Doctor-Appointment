package com.mediease.doctor;

import com.mediease.activity.ActivityLog.Actor;

/**
 * The signed-in doctor: their doctor id, account id and name.
 *
 * @param id     the doctor id ({@code doctors.id}), which owns schedules and appointments
 * @param userId the account id ({@code users.id}), the access token's subject
 */
public record DoctorRef(String id, String userId, String name) {

    /** The doctor as the activity log names them. */
    public Actor actor() {
        return new Actor(userId, name, "doctor");
    }
}

package com.mediease.admin;

/**
 * A new doctor and their sign-in. No password is set: an invite link, valid for 7 days, is
 * recorded in the email outbox for the doctor to choose one.
 *
 * @param email   the doctor's sign-in, at most 80 characters
 * @param phone   optional, a 10-digit mobile number
 * @param publish bookable at once; otherwise the doctor waits for approval
 */
record CreateDoctorRequest(DoctorForm doctor, String email, String phone, boolean publish) {
}

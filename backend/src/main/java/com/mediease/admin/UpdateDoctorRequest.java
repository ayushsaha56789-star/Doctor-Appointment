package com.mediease.admin;

/**
 * A doctor's edited profile.
 *
 * @param version the {@code version} the form was loaded with; when given and the doctor has
 *                changed since, the edit is refused (409 conflict) instead of overwriting it
 */
record UpdateDoctorRequest(DoctorForm doctor, Long version) {
}

package com.mediease.patient;

import com.mediease.common.error.ApiException;
import com.mediease.common.time.ClinicTime;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Map;

/** Value rules shared by the profile and family forms. */
final class Fields {

    static final String GENDER = "female|male|other";
    static final String GENDER_MESSAGE = "Choose female, male or other.";
    static final String BLOOD_GROUP = "A\\+|A-|B\\+|B-|AB\\+|AB-|O\\+|O-";
    static final String BLOOD_GROUP_MESSAGE = "Choose a blood group such as O+ or AB-.";
    static final String RELATION = "spouse|child|parent|sibling|grandparent|other";
    static final String RELATION_MESSAGE = "Choose spouse, child, parent, sibling, grandparent or other.";

    /** Labels such as allergies: at most this many, each at most {@link #LABEL_LENGTH} characters. */
    static final int MAX_LABELS = 20;
    static final int LABEL_LENGTH = 60;

    private static final LocalDate EARLIEST_DOB = LocalDate.of(1900, 1, 1);

    private Fields() {
    }

    /** 400 on {@code dob} if the date of birth is in the future or before 1900. */
    static void requirePlausibleDob(LocalDate dob, Clock clock) {
        if (dob.isAfter(ClinicTime.today(clock, ClinicTime.INDIA))) {
            throw ApiException.invalidFields(Map.of("dob", "The date of birth can’t be in the future."));
        }
        if (dob.isBefore(EARLIEST_DOB)) {
            throw ApiException.invalidFields(Map.of("dob", "Enter a date of birth after 1900."));
        }
    }
}

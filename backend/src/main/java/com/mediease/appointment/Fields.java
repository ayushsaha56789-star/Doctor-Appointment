package com.mediease.appointment;

/** Allowed values of appointment fields, and the messages shown when one is not allowed. */
final class Fields {

    static final String TIME = "([01]\\d|2[0-3]):[0-5]\\d";
    static final String TIME_MESSAGE = "Pick a time such as 10:30.";

    static final String MODE = "in-person|video";
    static final String MODE_MESSAGE = "Choose in-person or video.";

    static final String METHOD = "upi|card|netbanking|wallet|pay-later";
    static final String METHOD_MESSAGE = "Choose how to pay.";

    static final String STATUS = "pending|confirmed|completed|cancelled|rejected|no-show";
    static final String SCOPE = "upcoming|past|all";

    private Fields() {
    }
}

package com.mediease.admin;

/**
 * The inputs for a doctor's illustrated portrait (the app draws it; there are no photos).
 *
 * @param skin       1 to 6, lightest first
 * @param hair       short, side-part, buzz, bald, curly, long, bun, bob, ponytail, turban or hijab
 * @param hairColor  black, dark-brown, brown, grey or white
 * @param facialHair none, stubble, beard or moustache
 * @param bg         teal, blue, green, amber, purple, pink or navy
 */
record DoctorPortrait(Integer skin, String hair, String hairColor, String facialHair, Boolean glasses, Boolean bindi,
                      String bg) {
}

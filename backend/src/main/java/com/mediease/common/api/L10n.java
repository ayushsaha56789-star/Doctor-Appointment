package com.mediease.common.api;

/**
 * Text in the two languages the app supports, the same shape as the frontend's {@code {en, hi}}
 * values. The client shows the one that matches the user's language.
 */
public record L10n(String en, String hi) {

    public static L10n of(String en, String hi) {
        return new L10n(en, hi);
    }
}

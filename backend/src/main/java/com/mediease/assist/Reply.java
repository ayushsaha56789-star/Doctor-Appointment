package com.mediease.assist;

import java.util.List;

/**
 * A MediAssist reply, the app's {@code AssistantReply}: plain-text paragraphs (no HTML, no
 * markdown) with optional bullets, buttons and follow-up chips. Empty lists are left out.
 *
 * @param intent         the matched intent, e.g. "booking.how", "safety.emergency" or "fallback"
 * @param severity       normal, caution or emergency
 * @param showDisclaimer a health-related reply: the app shows "informational helper, not a doctor"
 */
public record Reply(String intent, String severity, List<String> paragraphs, List<String> bullets,
                    List<Action> actions, List<String> suggestions, Boolean showDisclaimer) {

    /**
     * A button under a reply or in the quick-action row.
     *
     * @param kind  navigate (an app route), prompt (text sent as if typed), call (a phone number)
     *              or tour (the onboarding tour's id)
     * @param tone  primary or danger; danger is kept for emergency calls
     */
    public record Action(String label, String icon, String kind, String value, String tone) {
    }
}

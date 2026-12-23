package com.mediease.assist;

import java.util.List;

/** What the MediAssist endpoints return. */
final class AssistViews {

    private AssistViews() {
    }

    /**
     * The chat's opening state.
     *
     * @param provider     the engine that answers, e.g. rule-based-v1
     * @param notice       the lines the chat always shows
     * @param greeting     the welcome message, with the person's own facts when signed in
     * @param quickActions the shortcut buttons for the role
     */
    record Greeting(String provider, Notice notice, Reply greeting, List<Reply.Action> quickActions) {
    }

    /**
     * @param tagline    under the assistant's name: an informational helper, not a doctor
     * @param disclaimer shown with health-related replies
     */
    record Notice(String tagline, String disclaimer) {
    }

    record Answer(String provider, Reply reply) {
    }
}

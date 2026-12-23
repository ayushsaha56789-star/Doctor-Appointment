package com.mediease.assist;

import java.util.List;

/**
 * Where MediAssist's replies come from, the app's {@code AssistantProvider}. The rule-based engine
 * is the only one today; a free or self-hosted model could take its place later without changing
 * the API. Whatever the provider, {@link AssistService} runs the safety checks first, so an
 * emergency or a request to diagnose never reaches it.
 */
interface AssistantProvider {

    /** Shown to the app so it can tell which engine answered, e.g. {@code rule-based-v1}. */
    String id();

    /** The welcome message, in the context's language. */
    Reply greeting(AssistContext ctx);

    /** The shortcut buttons for the role. */
    List<Reply.Action> quickActions(AssistContext ctx);

    /** The reply to one message; Hindi when the message has Devanagari, otherwise the context's language. */
    Reply reply(String message, AssistContext ctx);
}

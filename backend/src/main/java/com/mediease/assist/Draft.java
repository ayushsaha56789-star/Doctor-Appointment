package com.mediease.assist;

import com.mediease.common.api.L10n;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * A reply written once in both languages and resolved to one at the end, the app's {@code Draft}.
 * Built fluently: {@code Draft.of("booking.how").p(...).actions(...)}.
 */
final class Draft {

    /**
     * A button in both languages.
     *
     * @param value a route, prompt, phone number or tour id; the same in both languages unless it
     *              is a prompt
     */
    record ActionDraft(L10n label, String icon, String kind, L10n value, String tone) {

        ActionDraft withTone(String newTone) {
            return new ActionDraft(label, icon, kind, value, newTone);
        }

        Reply.Action resolve(String lang) {
            return new Reply.Action(Rx.pick(label, lang), icon, kind, Rx.pick(value, lang), tone);
        }
    }

    final String intent;
    private String severity;
    private final List<L10n> paragraphs = new ArrayList<>();
    private final List<L10n> bullets = new ArrayList<>();
    private final List<ActionDraft> actions = new ArrayList<>();
    private final List<L10n> suggestions = new ArrayList<>();
    private boolean disclaimer;

    private Draft(String intent) {
        this.intent = intent;
    }

    static Draft of(String intent) {
        return new Draft(intent);
    }

    Draft severity(String value) {
        severity = value;
        return this;
    }

    Draft caution() {
        return severity("caution");
    }

    Draft emergency() {
        return severity("emergency");
    }

    /** Shows the "informational helper, not a doctor" note. */
    Draft disclaimer() {
        disclaimer = true;
        return this;
    }

    Draft p(L10n... texts) {
        paragraphs.addAll(List.of(texts));
        return this;
    }

    Draft p(Collection<L10n> texts) {
        paragraphs.addAll(texts);
        return this;
    }

    /** Paragraphs added only when the condition holds, the app's {@code ...(cond ? [x] : [])}. */
    Draft pIf(boolean condition, L10n... texts) {
        return condition ? p(texts) : this;
    }

    Draft bullets(L10n... texts) {
        bullets.addAll(List.of(texts));
        return this;
    }

    Draft bullets(Collection<L10n> texts) {
        bullets.addAll(texts);
        return this;
    }

    Draft actions(ActionDraft... list) {
        actions.addAll(List.of(list));
        return this;
    }

    Draft actions(Collection<ActionDraft> list) {
        actions.addAll(list);
        return this;
    }

    Draft actionsIf(boolean condition, ActionDraft... list) {
        return condition ? actions(list) : this;
    }

    Draft suggestions(L10n... texts) {
        suggestions.addAll(List.of(texts));
        return this;
    }

    Draft suggestions(Collection<L10n> texts) {
        suggestions.addAll(texts);
        return this;
    }

    /** The reply in one language. The same button twice (two "Find a doctor" links) is noise. */
    Reply resolve(String lang) {
        List<Reply.Action> resolved = null;
        if (!actions.isEmpty()) {
            Set<String> seen = new LinkedHashSet<>();
            resolved = actions.stream()
                    .map(a -> a.resolve(lang))
                    .filter(a -> seen.add(a.kind() + " " + a.value()))
                    .toList();
        }
        return new Reply(intent, severity == null ? "normal" : severity, pickAll(paragraphs, lang),
                bullets.isEmpty() ? null : pickAll(bullets, lang), resolved,
                suggestions.isEmpty() ? null : pickAll(suggestions, lang), disclaimer ? Boolean.TRUE : null);
    }

    private static List<String> pickAll(List<L10n> texts, String lang) {
        return texts.stream().map(t -> Rx.pick(t, lang)).toList();
    }
}

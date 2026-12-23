package com.mediease.assist;

import static com.mediease.assist.Rx.T;

import com.mediease.common.api.L10n;
import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import com.mediease.demo.DemoStatus;
import java.util.List;
import org.springframework.stereotype.Service;

/**
 * Answers MediAssist messages. The safety checks run here, before the provider: an emergency, a
 * mention of self-harm, or a request to diagnose, prescribe or change treatment gets the fixed
 * safety reply whichever provider is configured. Messages are not stored or logged.
 */
@Service
class AssistService {

    static final L10n TAGLINE = T("Informational helper, not a doctor", "जानकारी देने वाला सहायक, डॉक्टर नहीं");
    static final L10n DISCLAIMER = T("General information only, not a diagnosis. Please consult a qualified doctor.",
            "यह सिर्फ़ सामान्य जानकारी है, निदान नहीं। कृपया किसी योग्य डॉक्टर से सलाह लें।");

    private final AssistantProvider provider;
    private final AssistFacts facts;
    private final DemoStatus demo;

    AssistService(AssistantProvider provider, AssistFacts facts, DemoStatus demo) {
        this.provider = provider;
        this.facts = facts;
        this.demo = demo;
    }

    /** The chat's opening state; {@code userId} is null for a guest. */
    AssistViews.Greeting greeting(String userId, String lang) {
        AssistContext ctx = context(userId, lang);
        return new AssistViews.Greeting(provider.id(),
                new AssistViews.Notice(Rx.pick(TAGLINE, lang), Rx.pick(DISCLAIMER, lang)),
                provider.greeting(ctx), provider.quickActions(ctx));
    }

    /** The reply to one message; {@code userId} is null for a guest. */
    AssistViews.Answer reply(String userId, AssistMessage body) {
        AssistContext ctx = context(userId, body.langOrDefault());
        Draft safety = Safety.screen(Rx.normalize(body.message()), ctx);
        Reply reply = safety != null
                ? safety.resolve(Rx.hasDevanagari(body.message()) ? "hi" : ctx.lang())
                : provider.reply(body.message(), ctx);
        return new AssistViews.Answer(provider.id(), reply);
    }

    private AssistContext context(String userId, String lang) {
        List<DemoStatus.Account> accounts = demo.current().map(DemoStatus.Seeded::accounts).orElse(List.of());
        if (userId == null) {
            return new AssistContext(lang, AssistContext.GUEST, null, AssistContext.Facts.NONE, accounts);
        }
        AssistFacts.Who who = facts.who(userId);
        if (who == null) {
            throw new ApiException(ErrorCode.SIGNED_OUT);
        }
        return new AssistContext(lang, who.role(), who.firstName(), facts.of(userId, who.role()), accounts);
    }
}

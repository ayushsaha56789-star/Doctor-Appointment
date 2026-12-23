package com.mediease.assist;

import static com.mediease.assist.Knowledge.roleSuggestions;
import static com.mediease.assist.Routes.EMERGENCY;
import static com.mediease.assist.Routes.go;
import static com.mediease.assist.Rx.R;
import static com.mediease.assist.Rx.T;
import static com.mediease.assist.Rx.count;
import static com.mediease.assist.Rx.drName;
import static com.mediease.assist.Rx.test;
import static com.mediease.policy.Policies.REQUEST_RESPONSE_HOURS;
import static com.mediease.policy.Policies.VIDEO_JOIN_EARLY_MINUTES;

import com.mediease.assist.AssistContext.Facts;
import com.mediease.assist.AssistContext.NextDose;
import com.mediease.assist.AssistContext.Upcoming;
import com.mediease.assist.Draft.ActionDraft;
import com.mediease.assist.Knowledge.Intent;
import com.mediease.assist.Knowledge.S;
import com.mediease.assist.Symptoms.Specialist;
import com.mediease.common.api.L10n;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

/**
 * MediAssist v1, the app's {@code RuleBasedAssistant} on the server: deterministic, no network,
 * no state. The patterns and wording are the app's, so both answer a message the same way.
 *
 * <p>Every message goes through these steps, first match wins:
 * <ol>
 *   <li>Safety: self-harm, emergency, then refusals (diagnose, prescribe, change treatment).</li>
 *   <li>Identity ("are you a doctor?").</li>
 *   <li>Personal facts (next appointment, next dose, today's schedule…), skipped when the message
 *       asks how to do something.</li>
 *   <li>Strong how-to intents ({@link Knowledge}).</li>
 *   <li>Symptom routing to a specialist, then a specialist asked for by name.</li>
 *   <li>Weak how-to intents.</li>
 *   <li>Small talk, then the fallback.</li>
 * </ol>
 * Replies are drafted in English and Hindi and resolved at the end: Hindi when the message
 * contains Devanagari, otherwise the context's language.
 */
@Component
class RuleBasedAssistant implements AssistantProvider {

    static final String ID = "rule-based-v1";

    @Override
    public String id() {
        return ID;
    }

    @Override
    public Reply greeting(AssistContext ctx) {
        return greetingDraft(ctx, "greeting").resolve(ctx.lang());
    }

    @Override
    public List<Reply.Action> quickActions(AssistContext ctx) {
        return Knowledge.roleQuickActions(ctx).stream().map(a -> a.resolve(ctx.lang())).toList();
    }

    @Override
    public Reply reply(String message, AssistContext ctx) {
        String lang = Rx.hasDevanagari(message) ? "hi" : ctx.lang();
        return draftReply(Rx.normalize(message), ctx).resolve(lang);
    }

    static Draft draftReply(String text, AssistContext ctx) {
        if (text.isBlank()) {
            return fallbackDraft(ctx);
        }

        // 1. Safety runs first on every message.
        Draft safety = Safety.screen(text, ctx);
        if (safety != null) {
            return safety;
        }

        // 2.
        if (test(IDENTITY, text)) {
            return identityDraft(ctx);
        }

        // 3.
        if (!test(HOWTO_VERB, text)) {
            Draft facts = factsDraft(text, ctx);
            if (facts != null) {
                return facts;
            }
        }

        // 4–6.
        Intent strong = Knowledge.find(text, ctx.role(), false);
        if (strong != null) {
            return strong.build().apply(ctx);
        }
        // A specialist's name is not a symptom ("skin doctor" asks for a dermatologist);
        // symptoms elsewhere in the message still win ("skin doctor for my rash").
        Specialist named = Symptoms.routeByName(text);
        Specialist symptom = Symptoms.routeSymptoms(named != null ? Symptoms.withoutNames(text) : text);
        if (symptom != null) {
            return specialistDraft(symptom, text, ctx, true);
        }
        if (named != null) {
            return specialistDraft(named, text, ctx, false);
        }
        Intent weak = Knowledge.find(text, ctx.role(), true);
        if (weak != null) {
            return weak.build().apply(ctx);
        }

        // 7.
        Draft smallTalk = smallTalk(text, ctx);
        return smallTalk != null ? smallTalk : fallbackDraft(ctx);
    }

    // --- Patterns. Inputs are normalized: lower case, no punctuation, padded with spaces.
    // Hindi parts never use \b (it is ASCII-only).

    /** "How do I…" or an action verb: the message wants a how-to, not a fact. */
    private static final Pattern HOWTO_VERB = R(
            "\\bhow (do|can|to|does|should|would|will)\\b",
            "\\b(kaise|kese|kaisey)\\b",
            "कैसे",
            "\\b(block|leave|cancel\\w*|reschedul\\w*|postpone|prepone|accept|reject|decline|approve|add|set|change|update|edit|upload|book)\\b",
            "रद्द",
            "बदल",
            "कैंसिल",
            "कैंसल",
            "जोड़",
            "अपलोड",
            "स्वीकार",
            "बुक कर");

    private static final Pattern NEXT_APPT = R(
            "\\b(next|upcoming|coming)\\b.{0,15}\\b(appointments?|visits?|bookings?|consultations?)\\b",
            "\\bwhen\\b.{0,25}\\b(my|the)\\b.{0,12}\\b(appointment|visit|consultation|booking)\\b",
            "\\b(do i have|have i got)\\b.{0,10}\\b(any |an? )?(appointments?|visits?|bookings?|consultations?)\\b",
            "\\bhow many (appointments?|visits?|bookings?)\\b",
            "\\b(my|any) (appointments?|visits?|consultations?)\\b.{0,12}\\b(today|tomorrow|tonight|this week)\\b",
            "\\b(agli|aane wali|aanewali) (appointment|visit|booking)",
            "\\b(appointment|visit|booking)\\b.{0,10}\\bkab\\b",
            "(अगली|आने वाली).{0,10}(अपॉइंटमेंट|विज़िट|बुकिंग|परामर्श)",
            "(अपॉइंटमेंट|विज़िट|बुकिंग).{0,20}कब",
            "(आज|कल).{0,6}(मेरी|मेरा|कोई).{0,6}(अपॉइंटमेंट|विज़िट)",
            "(मेरी|मेरा|कोई).{0,6}(अपॉइंटमेंट|विज़िट).{0,10}(आज|कल)",
            "कितनी.{0,10}(अपॉइंटमेंट|विज़िट)");

    private static final Pattern NEXT_DOSE = R(
            "\\bnext (dose|medicine|medication|pill|tablet|meds?)\\b",
            "\\bwhen\\b.{0,20}\\b(dose|medicines?|medications?|pills?|tablets?|meds)\\b.{0,10}\\b(due|time)\\b",
            "\\b(dose|medicines?|medications?|pills?|tablets?|meds)\\b.{0,12}\\b(due|kab)\\b",
            "\\b(agli|next) (dawa|dawai|dose|goli|khurak)",
            "\\b(dawa|dawai|goli)\\b.{0,12}\\bkab\\b",
            "अगली.{0,6}(दवा|दवाई|खुराक|गोली|डोज)",
            "(दवा|दवाई|खुराक|गोली).{0,15}कब");

    private static final Pattern DOCTOR_TODAY = R(
            "\\btoday\\b.{0,20}\\b(appointments?|schedule|patients?|visits?|consultations?)\\b",
            "\\b(appointments?|schedule|patients?|visits?|consultations?)\\b.{0,20}\\btoday\\b",
            "\\bhow many (appointments?|visits?|consultations?)\\b",
            "\\btoday'?s (schedule|list|appointments?)",
            "\\b(next|upcoming) (appointment|patient|visit|consultation)s?\\b",
            "\\baaj\\b.{0,15}\\b(appointments?|patients?|mareez|marij|visits?)",
            "\\bkitn[ei] (appointments?|patients?|mareez|marij)",
            "आज.{0,20}(अपॉइंटमेंट|मरीज़|विज़िट|शेड्यूल|परामर्श)",
            "कितनी.{0,10}अपॉइंटमेंट",
            "कितने.{0,10}मरीज़");

    private static final Pattern DOCTOR_REQUESTS = R(
            "\\b(pending|new|any|how many|open|unanswered)\\b.{0,10}\\b(booking )?requests?\\b",
            "\\brequests?\\b.{0,15}\\b(pending|waiting|left|today)\\b",
            "\\bkitn[ei] (requests?|anurodh)",
            "(कितने|कोई|नए|पेंडिंग).{0,10}(अनुरोध|रिक्वेस्ट)",
            "(अनुरोध|रिक्वेस्ट).{0,15}(बाकी|पेंडिंग|लंबित)");

    private static final Pattern ADMIN_APPROVALS = R(
            "\\b(pending|awaiting|waiting)\\b.{0,20}\\b(approvals?|doctors?|applications?|verifications?)\\b",
            "\\b(approvals?|applications?|doctors?)\\b.{0,20}\\b(pending|waiting|left)\\b",
            "\\bhow many\\b.{0,25}\\b(pending|awaiting|waiting|approv\\w*|applications?)\\b",
            "\\bkitn[ei]\\b.{0,15}\\b(approvals?|pending|doctors?)",
            "(कितने|कितनी).{0,20}(डॉक्टर|मंज़ूरी|आवेदन)",
            "(मंज़ूरी|अनुमोदन|आवेदन).{0,15}(बाकी|पेंडिंग|लंबित)",
            "लंबित मंज़ूरी",
            "पेंडिंग.{0,10}(डॉक्टर|मंज़ूरी|आवेदन)");

    private static final Pattern NOTIFS = R(
            "\\b(unread|new|any|how many)\\b.{0,10}\\b(notifications?|alerts?|messages?)\\b",
            "\\b(notifications?|alerts?)\\b.{0,10}\\b(unread|new|pending)\\b",
            "\\bdo i have\\b.{0,10}\\b(notifications?|alerts?|messages?)\\b",
            "(कितनी|कोई|नई|नए).{0,10}(सूचना|सूचनाएं|नोटिफिकेशन|मैसेज)");

    private static final Pattern IDENTITY = R(
            "\\bwho (are|r) (you|u)\\b",
            "\\bwhat (are|r) (you|u)( exactly)? $",
            "\\bare (you|u) (an? )?(real |actual |human |qualified |licensed )?(doctor|human|person|bot|robot|ai|machine|nurse|real)\\b",
            "\\b(your|ur) name\\b",
            "\\bwhat is mediassist\\b",
            "\\b(tum|aap|ap) (kaun|kon) (ho|hai|hain)\\b",
            "\\bkya (tum|aap|ap) (doctor|insaan|insan|bot|robot|real|asli)\\b",
            "(तुम|आप) कौन",
            "क्या (तुम|आप) (डॉक्टर|इंसान|रोबोट|बॉट|असली)",
            "(आपका|तुम्हारा) नाम");

    private static final Pattern THANKS = R("\\b(thanks?|thank (you|u)|thanku|thx|tysm|ty|shukriya|dhanyavaa?d|dhanyawaa?d)\\b", "धन्यवाद", "शुक्रिया");
    private static final Pattern BYE = R("\\b(bye|goodbye|good night|see (you|ya)|cya|tata|alvida)\\b", "अलविदा", "बाय", "शुभ रात्रि");
    private static final Pattern HOW_ARE_YOU = R("\\bhow (are|r) (you|u)\\b", "\\bhow do you do\\b", "\\b(kaise|kese) (ho|hain)\\b", "\\bkya haal",
            "(कैसे|कैसी) (हो|हैं)", "क्या हाल");
    private static final Pattern GREETING = R(
            "^ (hi|hello|hey|hii|helo|hiya|namaste|namaskar|namaskaar|good (morning|afternoon|evening))\\b",
            "^ (नमस्ते|नमस्कार|हेलो|हाय|सुप्रभात)");
    private static final Pattern CAPABILITIES = R(
            "\\bwhat (can|do) (you|u) do\\b",
            "\\bwhat (can|do) (you|u) (help|know)",
            "\\bhow (can|do) (you|u) help\\b",
            "\\bwhat are (you|u) (able|capable)",
            "^ (help|help me|i need help|need help)( please| pls| plz)? $",
            "\\b(kya|kia) (kar|kr) (sakte|sakta|sakti)",
            "\\bmadad (chahiye|karo|kijiye)",
            "(आप|तुम) क्या कर (सकते|सकती|सकता)",
            "^ (मदद|सहायता)( चाहिए| करें| करो)? $");
    private static final Pattern ACK = R(
            "^ (ok|okay|okk|k|cool|great|nice|fine|alright|got it|sure|yes|yeah|yep|yup|no|nope|hm+|theek hai|thik hai|acc?ha|achha|haa?n|ji|ji haan|nahi|nahin)( ji| thanks)? $",
            "^ (ठीक है|हां|हां जी|जी|अच्छा|ओके|नहीं|ना|बढ़िया) $");

    private static final Pattern VIDEO = R("\\b(video|online|virtual|tele ?(consult\\w*|medicine))\\b", "वीडियो", "ऑनलाइन");

    // --- Shared lines.

    private static final Map<String, L10n> ROLE_HELP = Map.of(
            AssistContext.GUEST, T(
                    "I can help you find the right doctor, explain how booking works and show you around MediEase.",
                    "मैं सही डॉक्टर ढूंढने, बुकिंग समझाने और MediEase दिखाने में आपकी मदद कर सकता हूं।"),
            AssistContext.PATIENT, T(
                    "I can help with booking, appointments, payments, records, reminders and finding the right specialist.",
                    "मैं बुकिंग, अपॉइंटमेंट, भुगतान, रिकॉर्ड, रिमाइंडर और सही विशेषज्ञ ढूंढने में मदद कर सकता हूं।"),
            AssistContext.DOCTOR, T(
                    "I can help with your schedule, booking requests, availability, prescriptions and follow-ups.",
                    "मैं आपके शेड्यूल, बुकिंग अनुरोध, उपलब्धता, पर्चे और फॉलो-अप में मदद कर सकता हूं।"),
            AssistContext.ADMIN, T(
                    "I can help with doctor approvals, users, appointments, reports and the activity log.",
                    "मैं डॉक्टरों की मंज़ूरी, यूज़र, अपॉइंटमेंट, रिपोर्ट और गतिविधि लॉग में मदद कर सकता हूं।"));

    private static L10n roleHelp(String role) {
        return ROLE_HELP.getOrDefault(role, ROLE_HELP.get(AssistContext.GUEST));
    }

    private static ActionDraft myAppointments(String tone) {
        return go(T("My appointments", "मेरी अपॉइंटमेंट"), "calendar-check", Routes.Patient.APPOINTMENTS, tone);
    }

    private static String rahaHai(int n) {
        return n == 1 ? "रहा है" : "रहे हैं";
    }

    private static L10n requestsLine(int n) {
        return n == 0
                ? T("You have no pending booking requests.", "कोई बुकिंग अनुरोध बाकी नहीं है।")
                : T(count(n, "booking request is", "booking requests are") + " waiting for your response. Please respond within "
                                + REQUEST_RESPONSE_HOURS + " hours.",
                        n + " बुकिंग अनुरोध आपके जवाब का इंतज़ार कर " + rahaHai(n) + "। कृपया " + REQUEST_RESPONSE_HOURS + " घंटे में जवाब दें।");
    }

    private static L10n approvalsLine(int n) {
        return n == 0
                ? T("No doctor profiles are waiting for approval.", "कोई डॉक्टर प्रोफ़ाइल मंज़ूरी के लिए बाकी नहीं है।")
                : T(count(n, "doctor profile is", "doctor profiles are") + " waiting for approval.",
                        n + " डॉक्टर प्रोफ़ाइल मंज़ूरी का इंतज़ार कर " + (n == 1 ? "रही है" : "रही हैं") + "।");
    }

    // --- Greeting, identity, small talk, fallback.

    static Draft greetingDraft(AssistContext ctx, String intent) {
        String name = ctx.userName() == null ? "" : ctx.userName().strip();
        boolean doctor = ctx.is(AssistContext.DOCTOR);
        String en = doctor ? (name.isEmpty() ? "Doctor" : drName(name)) : name;
        String hi = doctor ? (name.isEmpty() ? "डॉक्टर" : drName(name, "hi")) : name;
        L10n line = greetingLine(ctx);
        return Draft.of(intent)
                .p(T("Hi" + (en.isEmpty() ? "" : " " + en) + ", I'm MediAssist. " + line.en(),
                        "नमस्ते" + (hi.isEmpty() ? "" : " " + hi) + ", मैं MediAssist हूं। " + line.hi()))
                .suggestions(roleSuggestions(ctx.role()));
    }

    /** The greeting's second sentence: a personal fact when one is known. */
    private static L10n greetingLine(AssistContext ctx) {
        Facts f = ctx.facts();
        switch (ctx.role()) {
            case AssistContext.PATIENT -> {
                Upcoming next = f.upcoming() == null || f.upcoming().isEmpty() ? null : f.upcoming().getFirst();
                if (next != null) {
                    return T("Your next visit: " + drName(next.doctorName()) + ", " + next.dateLabel().en() + " at " + next.timeLabel().en() + ".",
                            "आपकी अगली विज़िट: " + drName(next.doctorName(), "hi") + ", " + next.dateLabel().hi() + ", " + next.timeLabel().hi() + "।");
                }
                NextDose dose = f.nextDose();
                if (dose != null) {
                    return T("Your next dose: " + dose.medicine() + " at " + dose.timeLabel().en() + ".",
                            "आपकी अगली खुराक: " + dose.medicine() + ", " + dose.timeLabel().hi() + "।");
                }
                return roleHelp(AssistContext.PATIENT);
            }
            case AssistContext.DOCTOR -> {
                Integer today = f.today();
                int pending = f.pendingRequests() == null ? 0 : f.pendingRequests();
                if (today != null) {
                    return T("You have " + (today == 0 ? "no appointments" : count(today, "appointment", "appointments")) + " today"
                                    + (pending > 0 ? " and " + count(pending, "request", "requests") + " to answer" : "") + ".",
                            "आज आपकी " + (today == 0 ? "कोई अपॉइंटमेंट नहीं है" : today + " अपॉइंटमेंट " + (today == 1 ? "है" : "हैं"))
                                    + (pending > 0 ? ", और " + pending + " अनुरोध जवाब का इंतज़ार कर " + rahaHai(pending) : "") + "।");
                }
                if (pending > 0) {
                    return T(count(pending, "booking request is", "booking requests are") + " waiting for your response.",
                            pending + " बुकिंग अनुरोध आपके जवाब का इंतज़ार कर " + rahaHai(pending) + "।");
                }
                return roleHelp(AssistContext.DOCTOR);
            }
            case AssistContext.ADMIN -> {
                return f.pendingApprovals() == null ? roleHelp(AssistContext.ADMIN) : approvalsLine(f.pendingApprovals());
            }
            default -> {
                return roleHelp(AssistContext.GUEST);
            }
        }
    }

    private static Draft identityDraft(AssistContext ctx) {
        return Draft.of("smalltalk.identity").disclaimer()
                .p(T("I'm MediAssist, a rule-based helper built into MediEase. I'm not a doctor and can't give medical advice, diagnose or prescribe.",
                                "मैं MediAssist हूं, MediEase में बना एक नियम-आधारित सहायक। मैं डॉक्टर नहीं हूं और चिकित्सा सलाह, निदान या दवा नहीं दे सकता।"),
                        roleHelp(ctx.role()))
                .suggestions(roleSuggestions(ctx.role()));
    }

    private static Draft capabilitiesDraft(AssistContext ctx) {
        boolean care = ctx.is(AssistContext.GUEST) || ctx.is(AssistContext.PATIENT);
        return Draft.of("help.capabilities")
                .p(roleHelp(ctx.role()),
                        T("I'm not a doctor, so I can't diagnose or suggest medicines. For a medical emergency, call " + EMERGENCY + ".",
                                "मैं डॉक्टर नहीं हूं, इसलिए निदान नहीं कर सकता और दवा नहीं सुझा सकता। मेडिकल आपातकाल में " + EMERGENCY + " पर कॉल करें।"))
                .actionsIf(care, Routes.tour())
                .actions(Routes.help(ctx.role()))
                .suggestions(roleSuggestions(ctx.role()));
    }

    private static Draft smallTalk(String text, AssistContext ctx) {
        List<L10n> suggestions = roleSuggestions(ctx.role());
        if (test(THANKS, text)) {
            return Draft.of("smalltalk.thanks")
                    .p(T("You're welcome! Is there anything else I can help with?", "आपका स्वागत है! क्या मैं किसी और चीज़ में मदद कर सकता हूं?"))
                    .suggestions(suggestions);
        }
        if (test(BYE, text)) {
            return Draft.of("smalltalk.bye")
                    .p(T("Take care! I'm here whenever you need help with MediEase.", "अपना ख़्याल रखें! जब भी MediEase में मदद चाहिए, मैं यहीं हूं।"));
        }
        if (test(HOW_ARE_YOU, text)) {
            return Draft.of("smalltalk.how-are-you")
                    .p(T("I'm doing well, thanks for asking! How can I help you today?", "मैं ठीक हूं, पूछने के लिए धन्यवाद! बताइए, आज मैं आपकी क्या मदद करूं?"))
                    .suggestions(suggestions);
        }
        if (test(CAPABILITIES, text)) {
            return capabilitiesDraft(ctx);
        }
        if (test(GREETING, text)) {
            return greetingDraft(ctx, "smalltalk.greeting");
        }
        if (test(ACK, text)) {
            return Draft.of("smalltalk.ack")
                    .p(T("Okay. I'm here if you need anything else.", "ठीक है। कुछ और चाहिए हो तो मैं यहीं हूं।"))
                    .suggestions(suggestions);
        }
        return null;
    }

    private static Draft fallbackDraft(AssistContext ctx) {
        L10n help = roleHelp(ctx.role());
        return Draft.of("fallback")
                .p(T("Sorry, I didn't quite get that. " + help.en(), "माफ़ कीजिए, मैं ठीक से समझ नहीं पाया। " + help.hi()),
                        T("Try a suggestion below or ask in other words. For a medical emergency, call " + EMERGENCY + ".",
                                "नीचे दिया कोई सुझाव आज़माएं या सवाल दूसरे शब्दों में पूछें। मेडिकल आपातकाल में " + EMERGENCY + " पर कॉल करें।"))
                .actions(Routes.help(ctx.role()))
                .suggestions(roleSuggestions(ctx.role()));
    }

    // --- Symptoms and specialists.

    private static Draft specialistDraft(Specialist spec, String text, AssistContext ctx, boolean symptom) {
        boolean wantsVideo = test(VIDEO, text);
        Draft draft = symptom
                ? Draft.of("symptom.route").caution().disclaimer()
                : Draft.of("doctors.find-specialist");
        draft.p(spec.line(),
                symptom
                        ? T("I can't diagnose, but you can book " + spec.who().en() + " below. If symptoms are severe or sudden, call " + EMERGENCY + ".",
                                "मैं निदान नहीं कर सकता, लेकिन आप नीचे " + spec.who().hi() + " से मिलने का समय बुक कर सकते हैं। अगर लक्षण गंभीर हों या अचानक शुरू हुए हों, तो "
                                        + EMERGENCY + " पर कॉल करें।")
                        : T("Compare fees, ratings and timings in the list, then book a slot that suits you.",
                                "सूची में फ़ीस, रेटिंग और समय की तुलना करें, फिर अपनी सुविधा का स्लॉट बुक करें।"));
        draft.pIf(wantsVideo && !spec.video(),
                T("Visits with " + spec.who().en() + " are in person only, not by video.", spec.who().hi() + " से मुलाक़ात सिर्फ़ क्लिनिक में होती है, वीडियो पर नहीं।"));
        draft.actions(Symptoms.findSpecialist(ctx.role(), spec, wantsVideo && spec.video()));
        draft.actionsIf(spec.video() && !wantsVideo,
                go(T("Video consultation", "वीडियो परामर्श"), "video",
                        Routes.doctorsRoute(ctx.role(), "specialization=" + spec.id() + "&mode=video")));
        return draft.suggestions(spec.video() ? List.of(S.VIDEO, S.PAY) : List.of(S.BOOK, S.PAY));
    }

    // --- Personal facts. A fact that is not known is never guessed.

    private static Draft factsDraft(String text, AssistContext ctx) {
        Facts f = ctx.facts();
        switch (ctx.role()) {
            case AssistContext.GUEST -> {
                if (test(NEXT_APPT, text)) {
                    return guestFactsDraft("facts.next-appointment");
                }
                if (test(NEXT_DOSE, text)) {
                    return guestFactsDraft("facts.next-dose");
                }
                return null;
            }
            case AssistContext.PATIENT -> {
                if (test(NEXT_APPT, text)) {
                    return nextAppointmentDraft(ctx);
                }
                if (test(NEXT_DOSE, text)) {
                    return nextDoseDraft(ctx);
                }
            }
            case AssistContext.DOCTOR -> {
                if (f.pendingRequests() != null && test(DOCTOR_REQUESTS, text)) {
                    return doctorRequestsDraft(f.pendingRequests());
                }
                if (test(DOCTOR_TODAY, text) || test(NEXT_APPT, text)) {
                    return doctorTodayDraft(ctx);
                }
            }
            case AssistContext.ADMIN -> {
                if (f.pendingApprovals() != null && test(ADMIN_APPROVALS, text)) {
                    return adminApprovalsDraft(f.pendingApprovals());
                }
            }
            default -> {
                return null;
            }
        }
        if (f.unread() != null && test(NOTIFS, text)) {
            return notificationsDraft(f.unread(), ctx);
        }
        return null;
    }

    private static Draft guestFactsDraft(String intent) {
        return Draft.of(intent)
                .p(T("Log in to see your appointments and medicine reminders here.", "अपनी अपॉइंटमेंट और दवा रिमाइंडर यहां देखने के लिए लॉग इन करें।"))
                .actions(Routes.login(), Routes.register())
                .suggestions(S.BOOK, S.DEMO);
    }

    private static Draft nextAppointmentDraft(AssistContext ctx) {
        List<Upcoming> list = ctx.facts().upcoming();
        if (list == null) {
            return Draft.of("facts.next-appointment")
                    .p(T("Your upcoming visits are in My appointments, soonest first.", "आपकी आने वाली विज़िट \"मेरी अपॉइंटमेंट\" में सबसे पहले वाली से शुरू होकर दिखती हैं।"))
                    .actions(myAppointments("primary"))
                    .suggestions(S.RESCHEDULE, S.CANCEL);
        }
        if (list.isEmpty()) {
            return Draft.of("facts.next-appointment")
                    .p(T("You don't have any upcoming appointments. Book one whenever you're ready.", "आपकी कोई आने वाली अपॉइंटमेंट नहीं है। जब चाहें, नई अपॉइंटमेंट बुक करें।"))
                    .actions(Routes.findDoctor(AssistContext.PATIENT, "", T("Book appointment", "अपॉइंटमेंट बुक करें")), myAppointments(null))
                    .suggestions(S.BOOK, S.RASH);
        }
        Upcoming next = list.getFirst();
        boolean video = "video".equals(next.mode());
        L10n status = "pending".equals(next.status())
                ? T("It's waiting for the doctor to confirm, usually within " + REQUEST_RESPONSE_HOURS + " hours.",
                        "यह डॉक्टर की पुष्टि का इंतज़ार कर रही है, आमतौर पर " + REQUEST_RESPONSE_HOURS + " घंटे में जवाब आता है।")
                : video
                        ? T("It's confirmed. You can join from the appointment page " + VIDEO_JOIN_EARLY_MINUTES + " minutes before the start.",
                                "यह कन्फ़र्म है। आप शुरू होने से " + VIDEO_JOIN_EARLY_MINUTES + " मिनट पहले अपॉइंटमेंट पेज से जुड़ सकते हैं।")
                        : T("It's confirmed. Please reach the clinic a few minutes early.", "यह कन्फ़र्म है। कृपया क्लिनिक कुछ मिनट पहले पहुंचें।");
        Draft draft = Draft.of("facts.next-appointment")
                .p(T("Your next appointment: " + drName(next.doctorName()) + " (" + next.specialization().en() + "), " + next.dateLabel().en()
                                        + " at " + next.timeLabel().en() + ", " + (video ? "by video" : "in person") + ".",
                                "आपकी अगली अपॉइंटमेंट: " + drName(next.doctorName(), "hi") + " (" + next.specialization().hi() + "), " + next.dateLabel().hi()
                                        + ", " + next.timeLabel().hi() + ", " + (video ? "वीडियो पर" : "क्लिनिक में") + "।"),
                        status)
                .actions(myAppointments("primary"))
                .suggestions(video ? List.of(S.VIDEO, S.RESCHEDULE) : List.of(S.RESCHEDULE, S.CANCEL));
        List<Upcoming> rest = list.subList(1, list.size());
        if (!rest.isEmpty()) {
            List<L10n> bullets = new ArrayList<>();
            for (Upcoming a : rest.subList(0, Math.min(3, rest.size()))) {
                bullets.add(T(drName(a.doctorName()) + ", " + a.dateLabel().en() + " at " + a.timeLabel().en(),
                        drName(a.doctorName(), "hi") + ", " + a.dateLabel().hi() + ", " + a.timeLabel().hi()));
            }
            draft.p(T("Also coming up:", "इसके बाद:")).bullets(bullets);
        }
        return draft;
    }

    private static Draft nextDoseDraft(AssistContext ctx) {
        NextDose dose = ctx.facts().nextDose();
        ActionDraft reminders = go(T("Medicine reminders", "दवा रिमाइंडर"), "pill", Routes.Patient.REMINDERS, "primary");
        if (dose == null) {
            return Draft.of("facts.next-dose")
                    .p(T("Your medicine schedule is in Reminders, where you can see each dose and mark it as taken.",
                            "आपकी दवाओं का शेड्यूल \"रिमाइंडर\" में है, जहां आप हर खुराक देख सकते हैं और उसे \"ले ली\" मार्क कर सकते हैं।"))
                    .actions(reminders)
                    .suggestions(S.REMINDERS);
        }
        return Draft.of("facts.next-dose").disclaimer()
                .p(T("Your next dose from your reminders: " + dose.medicine() + " at " + dose.timeLabel().en() + ".",
                                "आपके रिमाइंडर के अनुसार अगली खुराक: " + dose.medicine() + ", " + dose.timeLabel().hi() + "।"),
                        T("Mark it as taken in Reminders. For questions about the medicine itself, ask your doctor or pharmacist.",
                                "लेने के बाद उसे रिमाइंडर में \"ले ली\" मार्क करें। दवा से जुड़े सवाल अपने डॉक्टर या फ़ार्मासिस्ट से पूछें।"))
                .actions(reminders);
    }

    private static Draft doctorTodayDraft(AssistContext ctx) {
        Integer today = ctx.facts().today();
        int pending = ctx.facts().pendingRequests() == null ? 0 : ctx.facts().pendingRequests();
        L10n first = today == null
                ? T("Today's visits are in Appointments, in time order.", "आज की विज़िट \"अपॉइंटमेंट\" में समय के क्रम में दिखती हैं।")
                : today == 0
                        ? T("You have no appointments today.", "आज आपकी कोई अपॉइंटमेंट नहीं है।")
                        : T("You have " + count(today, "appointment", "appointments") + " today.", "आज आपकी " + today + " अपॉइंटमेंट " + (today == 1 ? "है" : "हैं") + "।");
        return Draft.of("facts.doctor-today")
                .p(first)
                .pIf(pending > 0, requestsLine(pending))
                .actions(go(T("Appointments", "अपॉइंटमेंट"), "calendar-check", Routes.Doctor.APPOINTMENTS, "primary"))
                .actionsIf(pending > 0, go(T("Requests", "अनुरोध"), "clipboard-list", Routes.Doctor.REQUESTS))
                .suggestions(S.AVAILABILITY, S.FOLLOWUPS);
    }

    private static Draft doctorRequestsDraft(int n) {
        return Draft.of("facts.doctor-requests")
                .p(requestsLine(n))
                .actions(go(T("Requests", "अनुरोध"), "clipboard-list", Routes.Doctor.REQUESTS, "primary"))
                .suggestions(S.ACCEPT, S.TODAY);
    }

    private static Draft adminApprovalsDraft(int n) {
        return Draft.of("facts.admin-approvals")
                .p(approvalsLine(n))
                .pIf(n > 0, T("Review each profile under Doctors, then approve or reject it.", "हर प्रोफ़ाइल को \"डॉक्टर\" में जांचें, फिर मंज़ूर या अस्वीकार करें।"))
                .actions(go(T("Doctors", "डॉक्टर"), "shield-check", Routes.Admin.DOCTORS, "primary"))
                .suggestions(S.ADD_DOCTOR, S.REPORTS);
    }

    private static Draft notificationsDraft(int n, AssistContext ctx) {
        return Draft.of("facts.notifications")
                .p(n == 0
                        ? T("You're all caught up: there are no unread notifications.", "आपने सब देख लिया है: कोई नई सूचना नहीं है।")
                        : T("You have " + count(n, "unread notification", "unread notifications") + ". Open the bell in the header to see them.",
                                "आपके पास " + n + " " + (n == 1 ? "नई सूचना है" : "नई सूचनाएं हैं") + "। उन्हें देखने के लिए हेडर में घंटी खोलें।"))
                .actionsIf(ctx.is(AssistContext.PATIENT), go(T("Notifications", "सूचनाएं"), "bell", Routes.Patient.NOTIFICATIONS, "primary"));
    }
}

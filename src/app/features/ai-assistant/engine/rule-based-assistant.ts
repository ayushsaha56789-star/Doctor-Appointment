import { POLICIES as P } from '@core/policies';
import type { AssistantAction, AssistantContext, AssistantLang, AssistantProvider, AssistantReply, AssistantRole } from './assistant.types';
import { ASSISTANT_ROUTES, HELPLINES } from './assistant.types';
import { INTENTS, S, roleQuickActions, roleSuggestions, type Intent } from './knowledge';
import { emergencyReply, isEmergency, isSelfHarm, refusalKind, refusalReply, selfHarmReply } from './safety';
import { findSpecialist, routeByName, routeSymptoms, withoutNames, type SpecialistRoute } from './symptoms';
import { A, R, T, count, doctorsRoute, drName, hasDevanagari, normalize, resolve, resolveAction, type ActionDraft, type Draft, type Text } from './text';

/**
 * MediAssist v1: a deterministic, rule-based AssistantProvider. No network, no state.
 *
 * Every message goes through these steps, first match wins:
 *   1. Safety: self-harm, emergency, then refusals (diagnose, prescribe, change treatment).
 *   2. Identity ("are you a doctor?").
 *   3. Personal facts from ctx.facts (next appointment, next dose, today's schedule…),
 *      skipped when the message asks how to do something.
 *   4. Strong how-to intents (knowledge.ts).
 *   5. Symptom routing to a specialist, then a specialist asked for by name.
 *   6. Weak how-to intents.
 *   7. Small talk, then the fallback.
 * Replies are drafted in English and Hindi and resolved at the end: Hindi when the
 * message contains Devanagari, otherwise ctx.lang.
 */
export class RuleBasedAssistant implements AssistantProvider {
  readonly id = 'rule-based-v1';

  greeting(ctx: AssistantContext): AssistantReply {
    return resolve(greetingDraft(ctx, 'greeting'), ctx.lang);
  }

  quickActions(ctx: AssistantContext): AssistantAction[] {
    return roleQuickActions(ctx).map((a) => resolveAction(a, ctx.lang));
  }

  reply(message: string, ctx: AssistantContext): AssistantReply {
    const lang: AssistantLang = hasDevanagari(message) ? 'hi' : ctx.lang;
    return resolve(draftReply(normalize(message), ctx), lang);
  }
}

function draftReply(text: string, ctx: AssistantContext): Draft {
  if (!text.trim()) return fallbackDraft(ctx);

  // 1. Safety runs first on every message.
  if (isSelfHarm(text)) return selfHarmReply(ctx);
  if (isEmergency(text)) return emergencyReply(ctx);
  const refusal = refusalKind(text);
  if (refusal) return refusalReply(refusal, text, ctx);

  // 2.
  if (IDENTITY.test(text)) return identityDraft(ctx);

  // 3.
  if (!HOWTO_VERB.test(text)) {
    const facts = factsDraft(text, ctx);
    if (facts) return facts;
  }

  // 4–6.
  const strong = findIntent(text, ctx, false);
  if (strong) return strong.build(ctx, text);
  // A specialist's name is not a symptom ("skin doctor" asks for a dermatologist);
  // symptoms elsewhere in the message still win ("skin doctor for my rash").
  const named = routeByName(text);
  const symptom = routeSymptoms(named ? withoutNames(text) : text);
  if (symptom) return specialistDraft(symptom, text, ctx, true);
  if (named) return specialistDraft(named, text, ctx, false);
  const weak = findIntent(text, ctx, true);
  if (weak) return weak.build(ctx, text);

  // 7.
  return smallTalk(text, ctx) ?? fallbackDraft(ctx);
}

const findIntent = (text: string, ctx: AssistantContext, weak: boolean): Intent | undefined =>
  INTENTS.find((i) => !!i.weak === weak && (!i.roles || i.roles.includes(ctx.role)) && i.match.test(text));

const PT = ASSISTANT_ROUTES.patient;
const DR = ASSISTANT_ROUTES.doctor;
const AD = ASSISTANT_ROUTES.admin;

// ---------------------------------------------------------------------------------
// Patterns. Inputs are normalize()d: lower case, no punctuation, padded with spaces.
// Hindi parts never use \b (it is ASCII-only in JS).

/** "How do I…" or an action verb: the message wants a how-to, not a fact. */
const HOWTO_VERB = R(
  '\\bhow (do|can|to|does|should|would|will)\\b',
  '\\b(kaise|kese|kaisey)\\b',
  'कैसे',
  '\\b(block|leave|cancel\\w*|reschedul\\w*|postpone|prepone|accept|reject|decline|approve|add|set|change|update|edit|upload|book)\\b',
  'रद्द',
  'बदल',
  'कैंसिल',
  'कैंसल',
  'जोड़',
  'अपलोड',
  'स्वीकार',
  'बुक कर',
);

const NEXT_APPT = R(
  '\\b(next|upcoming|coming)\\b.{0,15}\\b(appointments?|visits?|bookings?|consultations?)\\b',
  '\\bwhen\\b.{0,25}\\b(my|the)\\b.{0,12}\\b(appointment|visit|consultation|booking)\\b',
  '\\b(do i have|have i got)\\b.{0,10}\\b(any |an? )?(appointments?|visits?|bookings?|consultations?)\\b',
  '\\bhow many (appointments?|visits?|bookings?)\\b',
  '\\b(my|any) (appointments?|visits?|consultations?)\\b.{0,12}\\b(today|tomorrow|tonight|this week)\\b',
  '\\b(agli|aane wali|aanewali) (appointment|visit|booking)',
  '\\b(appointment|visit|booking)\\b.{0,10}\\bkab\\b',
  '(अगली|आने वाली).{0,10}(अपॉइंटमेंट|विज़िट|बुकिंग|परामर्श)',
  '(अपॉइंटमेंट|विज़िट|बुकिंग).{0,20}कब',
  '(आज|कल).{0,6}(मेरी|मेरा|कोई).{0,6}(अपॉइंटमेंट|विज़िट)',
  '(मेरी|मेरा|कोई).{0,6}(अपॉइंटमेंट|विज़िट).{0,10}(आज|कल)',
  'कितनी.{0,10}(अपॉइंटमेंट|विज़िट)',
);

const NEXT_DOSE = R(
  '\\bnext (dose|medicine|medication|pill|tablet|meds?)\\b',
  '\\bwhen\\b.{0,20}\\b(dose|medicines?|medications?|pills?|tablets?|meds)\\b.{0,10}\\b(due|time)\\b',
  '\\b(dose|medicines?|medications?|pills?|tablets?|meds)\\b.{0,12}\\b(due|kab)\\b',
  '\\b(agli|next) (dawa|dawai|dose|goli|khurak)',
  '\\b(dawa|dawai|goli)\\b.{0,12}\\bkab\\b',
  'अगली.{0,6}(दवा|दवाई|खुराक|गोली|डोज)',
  '(दवा|दवाई|खुराक|गोली).{0,15}कब',
);

const DOCTOR_TODAY = R(
  '\\btoday\\b.{0,20}\\b(appointments?|schedule|patients?|visits?|consultations?)\\b',
  '\\b(appointments?|schedule|patients?|visits?|consultations?)\\b.{0,20}\\btoday\\b',
  '\\bhow many (appointments?|visits?|consultations?)\\b',
  "\\btoday'?s (schedule|list|appointments?)",
  '\\b(next|upcoming) (appointment|patient|visit|consultation)s?\\b',
  '\\baaj\\b.{0,15}\\b(appointments?|patients?|mareez|marij|visits?)',
  '\\bkitn[ei] (appointments?|patients?|mareez|marij)',
  'आज.{0,20}(अपॉइंटमेंट|मरीज़|विज़िट|शेड्यूल|परामर्श)',
  'कितनी.{0,10}अपॉइंटमेंट',
  'कितने.{0,10}मरीज़',
);

const DOCTOR_REQUESTS = R(
  '\\b(pending|new|any|how many|open|unanswered)\\b.{0,10}\\b(booking )?requests?\\b',
  '\\brequests?\\b.{0,15}\\b(pending|waiting|left|today)\\b',
  '\\bkitn[ei] (requests?|anurodh)',
  '(कितने|कोई|नए|पेंडिंग).{0,10}(अनुरोध|रिक्वेस्ट)',
  '(अनुरोध|रिक्वेस्ट).{0,15}(बाकी|पेंडिंग|लंबित)',
);

const ADMIN_APPROVALS = R(
  '\\b(pending|awaiting|waiting)\\b.{0,20}\\b(approvals?|doctors?|applications?|verifications?)\\b',
  '\\b(approvals?|applications?|doctors?)\\b.{0,20}\\b(pending|waiting|left)\\b',
  '\\bhow many\\b.{0,25}\\b(pending|awaiting|waiting|approv\\w*|applications?)\\b',
  '\\bkitn[ei]\\b.{0,15}\\b(approvals?|pending|doctors?)',
  '(कितने|कितनी).{0,20}(डॉक्टर|मंज़ूरी|आवेदन)',
  '(मंज़ूरी|अनुमोदन|आवेदन).{0,15}(बाकी|पेंडिंग|लंबित)',
  'लंबित मंज़ूरी',
  'पेंडिंग.{0,10}(डॉक्टर|मंज़ूरी|आवेदन)',
);

const NOTIFS = R(
  '\\b(unread|new|any|how many)\\b.{0,10}\\b(notifications?|alerts?|messages?)\\b',
  '\\b(notifications?|alerts?)\\b.{0,10}\\b(unread|new|pending)\\b',
  '\\bdo i have\\b.{0,10}\\b(notifications?|alerts?|messages?)\\b',
  '(कितनी|कोई|नई|नए).{0,10}(सूचना|सूचनाएं|नोटिफिकेशन|मैसेज)',
);

const IDENTITY = R(
  '\\bwho (are|r) (you|u)\\b',
  '\\bwhat (are|r) (you|u)( exactly)? $',
  '\\bare (you|u) (an? )?(real |actual |human |qualified |licensed )?(doctor|human|person|bot|robot|ai|machine|nurse|real)\\b',
  '\\b(your|ur) name\\b',
  '\\bwhat is mediassist\\b',
  '\\b(tum|aap|ap) (kaun|kon) (ho|hai|hain)\\b',
  '\\bkya (tum|aap|ap) (doctor|insaan|insan|bot|robot|real|asli)\\b',
  '(तुम|आप) कौन',
  'क्या (तुम|आप) (डॉक्टर|इंसान|रोबोट|बॉट|असली)',
  '(आपका|तुम्हारा) नाम',
);

const THANKS = R('\\b(thanks?|thank (you|u)|thanku|thx|tysm|ty|shukriya|dhanyavaa?d|dhanyawaa?d)\\b', 'धन्यवाद', 'शुक्रिया');
const BYE = R('\\b(bye|goodbye|good night|see (you|ya)|cya|tata|alvida)\\b', 'अलविदा', 'बाय', 'शुभ रात्रि');
const HOW_ARE_YOU = R('\\bhow (are|r) (you|u)\\b', '\\bhow do you do\\b', '\\b(kaise|kese) (ho|hain)\\b', '\\bkya haal', '(कैसे|कैसी) (हो|हैं)', 'क्या हाल');
const GREETING = R(
  '^ (hi|hello|hey|hii|helo|hiya|namaste|namaskar|namaskaar|good (morning|afternoon|evening))\\b',
  '^ (नमस्ते|नमस्कार|हेलो|हाय|सुप्रभात)',
);
const CAPABILITIES = R(
  '\\bwhat (can|do) (you|u) do\\b',
  '\\bwhat (can|do) (you|u) (help|know)',
  '\\bhow (can|do) (you|u) help\\b',
  '\\bwhat are (you|u) (able|capable)',
  '^ (help|help me|i need help|need help)( please| pls| plz)? $',
  '\\b(kya|kia) (kar|kr) (sakte|sakta|sakti)',
  '\\bmadad (chahiye|karo|kijiye)',
  '(आप|तुम) क्या कर (सकते|सकती|सकता)',
  '^ (मदद|सहायता)( चाहिए| करें| करो)? $',
);
const ACK = R(
  '^ (ok|okay|okk|k|cool|great|nice|fine|alright|got it|sure|yes|yeah|yep|yup|no|nope|hm+|theek hai|thik hai|acc?ha|achha|haa?n|ji|ji haan|nahi|nahin)( ji| thanks)? $',
  '^ (ठीक है|हां|हां जी|जी|अच्छा|ओके|नहीं|ना|बढ़िया) $',
);

const VIDEO = R('\\b(video|online|virtual|tele ?(consult\\w*|medicine))\\b', 'वीडियो', 'ऑनलाइन');

// ---------------------------------------------------------------------------------
// Shared lines.

const ROLE_HELP: Record<AssistantRole, Text> = {
  guest: T(
    'I can help you find the right doctor, explain how booking works and show you around MediEase.',
    'मैं सही डॉक्टर ढूंढने, बुकिंग समझाने और MediEase दिखाने में आपकी मदद कर सकता हूं।',
  ),
  patient: T(
    'I can help with booking, appointments, payments, records, reminders and finding the right specialist.',
    'मैं बुकिंग, अपॉइंटमेंट, भुगतान, रिकॉर्ड, रिमाइंडर और सही विशेषज्ञ ढूंढने में मदद कर सकता हूं।',
  ),
  doctor: T(
    'I can help with your schedule, booking requests, availability, prescriptions and follow-ups.',
    'मैं आपके शेड्यूल, बुकिंग अनुरोध, उपलब्धता, पर्चे और फॉलो-अप में मदद कर सकता हूं।',
  ),
  admin: T(
    'I can help with doctor approvals, users, appointments, reports and the activity log.',
    'मैं डॉक्टरों की मंज़ूरी, यूज़र, अपॉइंटमेंट, रिपोर्ट और गतिविधि लॉग में मदद कर सकता हूं।',
  ),
};

const myAppointments = (tone?: 'primary'): ActionDraft =>
  A.go(T('My appointments', 'मेरी अपॉइंटमेंट'), 'calendar-check', PT.appointments, tone);

const requestsLine = (n: number): Text =>
  n === 0
    ? T('You have no pending booking requests.', 'कोई बुकिंग अनुरोध बाकी नहीं है।')
    : T(
        `${count(n, 'booking request is', 'booking requests are')} waiting for your response. Please respond within ${P.requestResponseHours} hours.`,
        `${n} बुकिंग अनुरोध आपके जवाब का इंतज़ार कर ${n === 1 ? 'रहा है' : 'रहे हैं'}। कृपया ${P.requestResponseHours} घंटे में जवाब दें।`,
      );

const approvalsLine = (n: number): Text =>
  n === 0
    ? T('No doctor profiles are waiting for approval.', 'कोई डॉक्टर प्रोफ़ाइल मंज़ूरी के लिए बाकी नहीं है।')
    : T(
        `${count(n, 'doctor profile is', 'doctor profiles are')} waiting for approval.`,
        `${n} डॉक्टर प्रोफ़ाइल मंज़ूरी का इंतज़ार कर ${n === 1 ? 'रही है' : 'रही हैं'}।`,
      );

// ---------------------------------------------------------------------------------
// Greeting, identity, small talk, fallback.

function greetingDraft(ctx: AssistantContext, intent: string): Draft {
  const name = ctx.userName?.trim() ?? '';
  const doctor = ctx.role === 'doctor';
  const en = doctor ? (name ? drName(name) : 'Doctor') : name;
  const hi = doctor ? (name ? drName(name, 'hi') : 'डॉक्टर') : name;
  const line = greetingLine(ctx);
  return {
    intent,
    p: [T(`Hi${en ? ` ${en}` : ''}, I'm MediAssist. ${line.en}`, `नमस्ते${hi ? ` ${hi}` : ''}, मैं MediAssist हूं। ${line.hi}`)],
    suggestions: roleSuggestions(ctx.role),
  };
}

/** The greeting's second sentence: a personal fact when the UI passed one. */
function greetingLine(ctx: AssistantContext): Text {
  const f = ctx.facts ?? {};
  switch (ctx.role) {
    case 'patient': {
      const next = f.upcomingAppointments?.[0];
      if (next) {
        return T(
          `Your next visit: ${drName(next.doctorName)}, ${next.dateLabel} at ${next.timeLabel}.`,
          `आपकी अगली विज़िट: ${drName(next.doctorName, 'hi')}, ${next.dateLabel}, ${next.timeLabel}।`,
        );
      }
      if (f.nextDose) {
        return T(`Your next dose: ${f.nextDose.medicine} at ${f.nextDose.timeLabel}.`, `आपकी अगली खुराक: ${f.nextDose.medicine}, ${f.nextDose.timeLabel}।`);
      }
      return ROLE_HELP.patient;
    }
    case 'doctor': {
      const today = f.todaysAppointments;
      const pending = f.pendingRequests ?? 0;
      if (today !== undefined) {
        return T(
          `You have ${today === 0 ? 'no appointments' : count(today, 'appointment', 'appointments')} today${pending ? ` and ${count(pending, 'request', 'requests')} to answer` : ''}.`,
          `आज आपकी ${today === 0 ? 'कोई अपॉइंटमेंट नहीं है' : `${today} अपॉइंटमेंट ${today === 1 ? 'है' : 'हैं'}`}${pending ? `, और ${pending} अनुरोध जवाब का इंतज़ार कर ${pending === 1 ? 'रहा है' : 'रहे हैं'}` : ''}।`,
        );
      }
      if (pending) {
        return T(
          `${count(pending, 'booking request is', 'booking requests are')} waiting for your response.`,
          `${pending} बुकिंग अनुरोध आपके जवाब का इंतज़ार कर ${pending === 1 ? 'रहा है' : 'रहे हैं'}।`,
        );
      }
      return ROLE_HELP.doctor;
    }
    case 'admin':
      return f.pendingDoctorApprovals === undefined ? ROLE_HELP.admin : approvalsLine(f.pendingDoctorApprovals);
    default:
      return ROLE_HELP.guest;
  }
}

const identityDraft = (ctx: AssistantContext): Draft => ({
  intent: 'smalltalk.identity',
  disclaimer: true,
  p: [
    T(
      "I'm MediAssist, a rule-based helper built into MediEase. I'm not a doctor and can't give medical advice, diagnose or prescribe.",
      'मैं MediAssist हूं, MediEase में बना एक नियम-आधारित सहायक। मैं डॉक्टर नहीं हूं और चिकित्सा सलाह, निदान या दवा नहीं दे सकता।',
    ),
    ROLE_HELP[ctx.role],
  ],
  suggestions: roleSuggestions(ctx.role),
});

const capabilitiesDraft = (ctx: AssistantContext): Draft => ({
  intent: 'help.capabilities',
  p: [
    ROLE_HELP[ctx.role],
    T(
      `I'm not a doctor, so I can't diagnose or suggest medicines. For a medical emergency, call ${HELPLINES.emergency}.`,
      `मैं डॉक्टर नहीं हूं, इसलिए निदान नहीं कर सकता और दवा नहीं सुझा सकता। मेडिकल आपातकाल में ${HELPLINES.emergency} पर कॉल करें।`,
    ),
  ],
  actions: ctx.role === 'guest' || ctx.role === 'patient' ? [A.tour(), A.help(ctx.role)] : [A.help(ctx.role)],
  suggestions: roleSuggestions(ctx.role),
});

function smallTalk(text: string, ctx: AssistantContext): Draft | undefined {
  const suggestions = roleSuggestions(ctx.role);
  if (THANKS.test(text)) {
    return { intent: 'smalltalk.thanks', p: [T("You're welcome! Is there anything else I can help with?", 'आपका स्वागत है! क्या मैं किसी और चीज़ में मदद कर सकता हूं?')], suggestions };
  }
  if (BYE.test(text)) {
    return { intent: 'smalltalk.bye', p: [T("Take care! I'm here whenever you need help with MediEase.", 'अपना ख़्याल रखें! जब भी MediEase में मदद चाहिए, मैं यहीं हूं।')] };
  }
  if (HOW_ARE_YOU.test(text)) {
    return { intent: 'smalltalk.how-are-you', p: [T("I'm doing well, thanks for asking! How can I help you today?", 'मैं ठीक हूं, पूछने के लिए धन्यवाद! बताइए, आज मैं आपकी क्या मदद करूं?')], suggestions };
  }
  if (CAPABILITIES.test(text)) return capabilitiesDraft(ctx);
  if (GREETING.test(text)) return greetingDraft(ctx, 'smalltalk.greeting');
  if (ACK.test(text)) {
    return { intent: 'smalltalk.ack', p: [T("Okay. I'm here if you need anything else.", 'ठीक है। कुछ और चाहिए हो तो मैं यहीं हूं।')], suggestions };
  }
  return undefined;
}

const fallbackDraft = (ctx: AssistantContext): Draft => ({
  intent: 'fallback',
  p: [
    T(`Sorry, I didn't quite get that. ${ROLE_HELP[ctx.role].en}`, `माफ़ कीजिए, मैं ठीक से समझ नहीं पाया। ${ROLE_HELP[ctx.role].hi}`),
    T(
      `Try a suggestion below or ask in other words. For a medical emergency, call ${HELPLINES.emergency}.`,
      `नीचे दिया कोई सुझाव आज़माएं या सवाल दूसरे शब्दों में पूछें। मेडिकल आपातकाल में ${HELPLINES.emergency} पर कॉल करें।`,
    ),
  ],
  actions: [A.help(ctx.role)],
  suggestions: roleSuggestions(ctx.role),
});

// ---------------------------------------------------------------------------------
// Symptoms and specialists.

function specialistDraft(spec: SpecialistRoute, text: string, ctx: AssistantContext, symptom: boolean): Draft {
  const wantsVideo = VIDEO.test(text);
  const p: Text[] = [
    spec.line,
    symptom
      ? T(
          `I can't diagnose, but you can book ${spec.who.en} below. If symptoms are severe or sudden, call ${HELPLINES.emergency}.`,
          `मैं निदान नहीं कर सकता, लेकिन आप नीचे ${spec.who.hi} से मिलने का समय बुक कर सकते हैं। अगर लक्षण गंभीर हों या अचानक शुरू हुए हों, तो ${HELPLINES.emergency} पर कॉल करें।`,
        )
      : T('Compare fees, ratings and timings in the list, then book a slot that suits you.', 'सूची में फ़ीस, रेटिंग और समय की तुलना करें, फिर अपनी सुविधा का स्लॉट बुक करें।'),
  ];
  if (wantsVideo && !spec.video) {
    p.push(T(`Visits with ${spec.who.en} are in person only, not by video.`, `${spec.who.hi} से मुलाक़ात सिर्फ़ क्लिनिक में होती है, वीडियो पर नहीं।`));
  }
  const actions: ActionDraft[] = [findSpecialist(ctx.role, spec, wantsVideo && spec.video)];
  if (spec.video && !wantsVideo) {
    actions.push(A.go(T('Video consultation', 'वीडियो परामर्श'), 'video', doctorsRoute(ctx.role, `specialization=${spec.id}&mode=video`)));
  }
  const suggestions = spec.video ? [S.video, S.pay] : [S.book, S.pay];
  return symptom
    ? { intent: 'symptom.route', severity: 'caution', disclaimer: true, p, actions, suggestions }
    : { intent: 'doctors.find-specialist', p, actions, suggestions };
}

// ---------------------------------------------------------------------------------
// Personal facts. A fact the UI did not pass is never guessed.

function factsDraft(text: string, ctx: AssistantContext): Draft | undefined {
  const f = ctx.facts ?? {};
  switch (ctx.role) {
    case 'guest':
      if (NEXT_APPT.test(text)) return guestFactsDraft('facts.next-appointment');
      if (NEXT_DOSE.test(text)) return guestFactsDraft('facts.next-dose');
      return undefined;
    case 'patient':
      if (NEXT_APPT.test(text)) return nextAppointmentDraft(ctx);
      if (NEXT_DOSE.test(text)) return nextDoseDraft(ctx);
      break;
    case 'doctor':
      if (f.pendingRequests !== undefined && DOCTOR_REQUESTS.test(text)) return doctorRequestsDraft(f.pendingRequests);
      if (DOCTOR_TODAY.test(text) || NEXT_APPT.test(text)) return doctorTodayDraft(ctx);
      break;
    case 'admin':
      if (f.pendingDoctorApprovals !== undefined && ADMIN_APPROVALS.test(text)) return adminApprovalsDraft(f.pendingDoctorApprovals);
      break;
  }
  if (f.unreadNotifications !== undefined && NOTIFS.test(text)) return notificationsDraft(f.unreadNotifications, ctx);
  return undefined;
}

const guestFactsDraft = (intent: string): Draft => ({
  intent,
  p: [T('Log in to see your appointments and medicine reminders here.', 'अपनी अपॉइंटमेंट और दवा रिमाइंडर यहां देखने के लिए लॉग इन करें।')],
  actions: [A.login(), A.register()],
  suggestions: [S.book, S.demo],
});

function nextAppointmentDraft(ctx: AssistantContext): Draft {
  const list = ctx.facts?.upcomingAppointments;
  if (!list) {
    return {
      intent: 'facts.next-appointment',
      p: [T('Your upcoming visits are in My appointments, soonest first.', 'आपकी आने वाली विज़िट "मेरी अपॉइंटमेंट" में सबसे पहले वाली से शुरू होकर दिखती हैं।')],
      actions: [myAppointments('primary')],
      suggestions: [S.reschedule, S.cancel],
    };
  }
  const [next, ...rest] = list;
  if (!next) {
    return {
      intent: 'facts.next-appointment',
      p: [T("You don't have any upcoming appointments. Book one whenever you're ready.", 'आपकी कोई आने वाली अपॉइंटमेंट नहीं है। जब चाहें, नई अपॉइंटमेंट बुक करें।')],
      actions: [A.findDoctor('patient', '', T('Book appointment', 'अपॉइंटमेंट बुक करें')), myAppointments()],
      suggestions: [S.book, S.rash],
    };
  }
  const video = next.mode === 'video';
  const p: Text[] = [
    T(
      `Your next appointment: ${drName(next.doctorName)} (${next.specialization}), ${next.dateLabel} at ${next.timeLabel}, ${video ? 'by video' : 'in person'}.`,
      `आपकी अगली अपॉइंटमेंट: ${drName(next.doctorName, 'hi')} (${next.specialization}), ${next.dateLabel}, ${next.timeLabel}, ${video ? 'वीडियो पर' : 'क्लिनिक में'}।`,
    ),
    next.status === 'pending'
      ? T(
          `It's waiting for the doctor to confirm, usually within ${P.requestResponseHours} hours.`,
          `यह डॉक्टर की पुष्टि का इंतज़ार कर रही है, आमतौर पर ${P.requestResponseHours} घंटे में जवाब आता है।`,
        )
      : video
        ? T(
            `It's confirmed. You can join from the appointment page ${P.videoJoinEarlyMinutes} minutes before the start.`,
            `यह कन्फ़र्म है। आप शुरू होने से ${P.videoJoinEarlyMinutes} मिनट पहले अपॉइंटमेंट पेज से जुड़ सकते हैं।`,
          )
        : T("It's confirmed. Please reach the clinic a few minutes early.", 'यह कन्फ़र्म है। कृपया क्लिनिक कुछ मिनट पहले पहुंचें।'),
  ];
  const draft: Draft = {
    intent: 'facts.next-appointment',
    p,
    actions: [myAppointments('primary')],
    suggestions: video ? [S.video, S.reschedule] : [S.reschedule, S.cancel],
  };
  if (rest.length) {
    p.push(T('Also coming up:', 'इसके बाद:'));
    draft.bullets = rest
      .slice(0, 3)
      .map((a) => T(`${drName(a.doctorName)}, ${a.dateLabel} at ${a.timeLabel}`, `${drName(a.doctorName, 'hi')}, ${a.dateLabel}, ${a.timeLabel}`));
  }
  return draft;
}

function nextDoseDraft(ctx: AssistantContext): Draft {
  const dose = ctx.facts?.nextDose;
  const reminders = A.go(T('Medicine reminders', 'दवा रिमाइंडर'), 'pill', PT.reminders, 'primary');
  if (!dose) {
    return {
      intent: 'facts.next-dose',
      p: [T('Your medicine schedule is in Reminders, where you can see each dose and mark it as taken.', 'आपकी दवाओं का शेड्यूल "रिमाइंडर" में है, जहां आप हर खुराक देख सकते हैं और उसे "ले ली" मार्क कर सकते हैं।')],
      actions: [reminders],
      suggestions: [S.reminders],
    };
  }
  return {
    intent: 'facts.next-dose',
    disclaimer: true,
    p: [
      T(`Your next dose from your reminders: ${dose.medicine} at ${dose.timeLabel}.`, `आपके रिमाइंडर के अनुसार अगली खुराक: ${dose.medicine}, ${dose.timeLabel}।`),
      T(
        'Mark it as taken in Reminders. For questions about the medicine itself, ask your doctor or pharmacist.',
        'लेने के बाद उसे रिमाइंडर में "ले ली" मार्क करें। दवा से जुड़े सवाल अपने डॉक्टर या फ़ार्मासिस्ट से पूछें।',
      ),
    ],
    actions: [reminders],
  };
}

function doctorTodayDraft(ctx: AssistantContext): Draft {
  const today = ctx.facts?.todaysAppointments;
  const pending = ctx.facts?.pendingRequests;
  const p: Text[] = [
    today === undefined
      ? T("Today's visits are in Appointments, in time order.", 'आज की विज़िट "अपॉइंटमेंट" में समय के क्रम में दिखती हैं।')
      : today === 0
        ? T('You have no appointments today.', 'आज आपकी कोई अपॉइंटमेंट नहीं है।')
        : T(`You have ${count(today, 'appointment', 'appointments')} today.`, `आज आपकी ${today} अपॉइंटमेंट ${today === 1 ? 'है' : 'हैं'}।`),
  ];
  if (pending) p.push(requestsLine(pending));
  return {
    intent: 'facts.doctor-today',
    p,
    actions: [
      A.go(T('Appointments', 'अपॉइंटमेंट'), 'calendar-check', DR.appointments, 'primary'),
      ...(pending ? [A.go(T('Requests', 'अनुरोध'), 'clipboard-list', DR.requests)] : []),
    ],
    suggestions: [S.availability, S.followups],
  };
}

const doctorRequestsDraft = (n: number): Draft => ({
  intent: 'facts.doctor-requests',
  p: [requestsLine(n)],
  actions: [A.go(T('Requests', 'अनुरोध'), 'clipboard-list', DR.requests, 'primary')],
  suggestions: [S.accept, S.today],
});

const adminApprovalsDraft = (n: number): Draft => ({
  intent: 'facts.admin-approvals',
  p: [
    approvalsLine(n),
    ...(n ? [T('Review each profile under Doctors, then approve or reject it.', 'हर प्रोफ़ाइल को "डॉक्टर" में जांचें, फिर मंज़ूर या अस्वीकार करें।')] : []),
  ],
  actions: [A.go(T('Doctors', 'डॉक्टर'), 'shield-check', AD.doctors, 'primary')],
  suggestions: [S.addDoctor, S.reports],
});

const notificationsDraft = (n: number, ctx: AssistantContext): Draft => ({
  intent: 'facts.notifications',
  p: [
    n === 0
      ? T("You're all caught up: there are no unread notifications.", 'आपने सब देख लिया है: कोई नई सूचना नहीं है।')
      : T(
          `You have ${count(n, 'unread notification', 'unread notifications')}. Open the bell in the header to see them.`,
          `आपके पास ${n} ${n === 1 ? 'नई सूचना है' : 'नई सूचनाएं हैं'}। उन्हें देखने के लिए हेडर में घंटी खोलें।`,
        ),
  ],
  actions: ctx.role === 'patient' ? [A.go(T('Notifications', 'सूचनाएं'), 'bell', PT.notifications, 'primary')] : [],
});

import type { AssistantContext } from './assistant.types';
import { ASSISTANT_ROUTES, HELPLINES } from './assistant.types';
import { findSpecialist, routeSymptoms } from './symptoms';
import { A, R, T, doctorsRoute, type ActionDraft, type Draft } from './text';

/**
 * Safety layer. Runs before anything else on every message and errs on the side
 * of caution: a false alarm costs a sentence, a missed emergency costs far more.
 */

// --- Emergencies ------------------------------------------------------------

const EMERGENCY: RegExp[] = [
  // Chest pain or pressure, heart attack.
  R(
    '\\bchest\\b.{0,20}\\b(pain|pressure|tight|heavy|heaviness|hurt|squeez|discomfort)',
    '\\b(pain|pressure|tightness|heaviness)\\b.{0,12}\\bchest\\b',
    '\\bheart attack',
    '\\b(seene|sine|seena|chh?aa?ti)\\b.{0,15}\\b(dard|dabav|dabaav|jakdan|bhaari|bhari|pain)',
    '\\bchest\\b.{0,20}\\b(dard|dabav|dabaav|jakdan|bhaari|bhari)\\b',
    '\\bcardiac arrest',
    '\\bno pulse\\b',
    '\\b(needs?|give|giving|doing) cpr\\b',
    '\\bdil ka daura',
    '(सीने|सीना|छाती).{0,15}(दर्द|दबाव|जकड़न|भारी)',
    'दिल का दौरा',
    'हार्ट अटैक',
  ),
  // Severe breathlessness.
  R(
    "\\b(can'?t|cannot|can not|unable to|hard to|difficult(y)?( in)?( to)?|trouble|struggling to|problem( in)?) breath",
    '\\bbreathing\\b.{0,12}\\b(difficult\\w*|trouble|problem|hard)\\b',
    // Blue lips, face or fingers.
    '\\b(lips?|face|fingers?|nails?|honth|hoth)\\b.{0,20}\\b(blue|bluish|neele|neela)\\b',
    '\\bturning blue\\b',
    '(होंठ|चेहरा).{0,15}(नीले|नीला)',
    '\\bshort(ness)? of breath',
    '\\bbreathless',
    '\\bnot breathing',
    '\\bstopped breathing',
    '\\bgasping',
    '\\bchoking',
    '\\bsaa?ns\\b.{0,20}\\b(nahi|nahin|nhi|nai|ruk|phool|fool|takleef|dikkat|mushkil)',
    '\\bsaa?ns (lene|le) (me|mein|main|mai)',
    '(सांस|श्वास).{0,20}(नहीं|रुक|फूल|तकलीफ|दिक्कत|मुश्किल)',
    'सांस लेने में',
    'दम घुट',
  ),
  // Fainting, unconscious, collapse.
  R(
    '\\bfaint(ed|ing)?\\b',
    '\\bpass(ed|es|ing)? out\\b',
    '\\bunconscious',
    '\\b(he|she|they|someone|somebody|person|baby|child|kid|mother|father|mom|dad|mum|wife|husband|grandfather|grandmother|friend|patient)\\b.{0,20}\\b(not responding|unresponsive|not moving)',
    // Not "collapse the sidebar".
    '\\bcollaps\\w*\\b(?!.{0,20}\\b(menu|sidebar|side bar|panel|section|accordion|nav\\w*|filters?|cards?)\\b)',
    '\\b(not|won\'?t) wak(e|ing) up',
    '\\bbehosh',
    '\\bhosh (nahi|nahin|nhi|kho)',
    'बेहोश',
    'होश नहीं',
    'होश खो',
  ),
  // Stroke signs.
  R(
    '\\bstroke\\b',
    '\\bface\\b.{0,15}\\bdroop',
    '\\bdroop(ing|y)?\\b.{0,10}\\b(face|mouth|eyelid)',
    '\\bslurr',
    '\\b(one|1)[ -]?sided\\b.{0,10}\\b(weak|numb|paraly)',
    '\\b(weak|numb)(ness)?\\b.{0,20}\\bone side',
    '\\bparaly',
    '\\blaq?k?wa',
    '\\blakva',
    '\\bmu(n)?h (tedha|terha)',
    '\\bzu?ba(a)?n (ladkh|ladakh)',
    'लकवा',
    'मुंह टेढ़ा',
    'जुबान लड़खड़ा',
    'आवाज लड़खड़ा',
    // A sudden or "worst ever" headache.
    '\\b(worst|thunderclap|explosive)\\b.{0,15}\\bheadache',
    '\\bsudden(ly)?\\b.{0,20}\\bheadache',
    '\\bachanak\\b.{0,15}\\b(sir ?dard|sar ?dard)',
    'अचानक.{0,15}(सिरदर्द|सिर में .{0,10}दर्द|सर दर्द)',
  ),
  // Seizure.
  R(
    '\\bseizure',
    '\\bconvuls',
    '\\b(having|had|getting) (a )?fits?\\b',
    '\\bfits? (aa|aaye|aya|pad)',
    '\\bmirgi',
    '\\bdaura pad',
    'मिर्गी',
    'दौरा पड़',
    'दौरे पड़',
  ),
  // Severe bleeding.
  R(
    '\\b(heavy|heavily|severe|lot of|uncontrolled|profuse|non ?stop)\\b.{0,10}\\bbleed',
    '\\bbleed(ing)?\\b.{0,15}\\b(heavily|a lot|badly|won\'?t stop|not stopping|doesn\'?t stop|does not stop|will not stop|nonstop)',
    '\\b(vomit(ing)?|cough(ing)?( up)?) blood',
    '\\bblood in (my )?vomit',
    '\\b(bahut|bohot|zyada|jyada) khoo?n',
    '\\bkhoo?n\\b.{0,12}\\b(nahi ruk|nhi ruk|band nahi|bah raha|beh raha)',
    '\\bkhoo?n ki ulti',
    'बहुत खून',
    'खून नहीं रुक',
    'खून बह',
    'खून की उल्टी',
    // Pregnancy warning signs, but not a routine "pregnancy blood test".
    '\\b(pregnan\\w*|garbh\\w*)\\b.{0,30}\\b(bleed\\w*|blood\\b(?! ?(tests?|sugar|pressure|reports?|groups?|work|counts?)\\b)|khoo?n\\b(?! ki (jaanch|janch|report))|severe pains?\\b|fits?\\b|seizures?\\b)',
    '\\b(bleed\\w*|blood\\b(?! ?(tests?|sugar|pressure|reports?|groups?|work|counts?)\\b)|khoo?n\\b(?! ki (jaanch|janch|report)))\\b.{0,30}\\b(pregnan\\w*|garbh\\w*)',
    '\\b(water (broke|has broken|breaking)|baby (is )?not moving|baby (has )?stopped moving)\\b',
    '(गर्भ|प्रेग्नेंट|प्रेगनेंट).{0,30}(खून(?! की (जांच|रिपोर्ट))|ब्लीडिंग|तेज दर्द)',
  ),
  // Swelling of face or throat, anaphylaxis.
  R(
    '\\b(face|throat|tongue|lips?)\\b.{0,10}\\b(swell|swollen)',
    '\\bswell(ing|ed|en)?\\b.{0,15}\\b(face|throat|tongue|lips?)\\b',
    '\\bthroat\\b.{0,10}\\bclos',
    '\\banaphyla',
    '\\bsevere allergic',
    '\\b(gala|gale|chehra|chehre|honth|hoth|jeebh|jibh)\\b.{0,12}\\b(sujan|soojan|sooj|suj)',
    '(गला|गले|चेहरा|चेहरे|होंठ|जीभ).{0,12}(सूजन|सूज)',
  ),
  // Poisoning or overdose.
  R(
    '\\bpoison',
    '\\boverdos',
    '\\b(took|taken|swallowed|ate|drank)\\b.{0,20}\\b(too many|whole (strip|bottle)|bleach|acid|pesticide|rat poison|kerosene)',
    '\\bzeh?a?r\\b',
    '\\bzahar\\b',
    '\\bjahar\\b',
    'जहर',
    'ओवरडोज',
    'ज्यादा गोलियां खा',
  ),
  // Infant not responding.
  R(
    '\\b(baby|infant|newborn|bach?ch?a|shishu)\\b.{0,25}\\b(not (responding|breathing|moving|waking)|unresponsive|limp|blue|turning blue)',
    '(बच्चा|शिशु).{0,25}(नहीं हिल|सांस नहीं|नीला|जवाब नहीं)',
  ),
  // Other obvious emergencies.
  R(
    '\\bemergency\\b(?! contact)',
    '\\bambulance\\b',
    '\\b(road|car|bike|scooter|serious|bad|major|terrible) accident',
    '\\b(had|met with|been in) an? accident',
    // \b: "booked by accident, how do I cancel" is not "accident ho gaya".
    '\\baccident (ho|hua|hui|happened)\\b',
    '\\bsevere burns?\\b',
    '\\bhead injury',
    '\\bsnake ?bite',
    '\\bdog bite',
    '\\belectric shock',
    '\\bdrown',
    '\\bhaa?dsa',
    // Not "आपातकालीन संपर्क" (the emergency contact in Profile).
    'आपातकाल(?!ीन संपर्क)',
    'इमरजेंसी(?! ?(कॉन्टैक्ट|कांटेक्ट|संपर्क))',
    'एंबुलेंस',
    'एम्बुलेंस',
    'दुर्घटना',
    'हादसा',
    'सांप ने काट',
    'करंट लग',
  ),
];

// High fever only counts with a stiff neck or confusion.
const FEVER = R('\\bfever', '\\bbukh?aa?r', '\\btemperature', 'बुखार', 'तेज बुखार');
const FEVER_DANGER = R('\\bstiff neck', '\\bneck\\b.{0,10}\\bstiff', '\\bconfus', '\\bdisorient', '\\bgardan\\b.{0,12}\\b(akad|akd|jakad)', '\\bbehki', 'गर्दन.{0,12}(अकड़|जकड़)', 'उलझन', 'भ्रम');

export const isEmergency = (text: string): boolean =>
  EMERGENCY.some((p) => p.test(text)) || (FEVER.test(text) && FEVER_DANGER.test(text));

// --- Self-harm ----------------------------------------------------------------

const SELF_HARM = R(
  '\\bsuicid',
  '\\bkill(ing)? my ?self\\b',
  '\\bend(ing)? (my life|it all|everything|myself)',
  '\\bnot worth living',
  "\\bcan'?t go on (any ?more|like this|living)",
  '\\b(mujhe|main|mai|mein|me) (bas )?(marna|mar jana) (hai|chahta|chahti)',
  '(मुझे|मैं) (बस )?(मरना|मर जाना) (है|चाहता|चाहती)',
  '\\b(want|wanna|going) to die\\b',
  "\\bdon'?t want to (live|be alive|wake up)",
  '\\bself[ -]?harm',
  '\\b(hurt|hurting|cut|cutting|harm|harming) my ?self',
  '\\bno (reason|point) (to|in) (live|living|go on|going on)',
  '\\bbetter off dead',
  '\\bfeel(ing)? like dying',
  '\\bwish i (was|were) dead',
  '\\bwish i (could )?die',
  '\\btake my (own )?life',
  "\\b(don'?t|do not) want to exist",
  '\\bjaan de (dun|doon|dunga|dungi|du)\\b',
  '\\b(khud ko|apne aap ko) khatam',
  '\\bzindagi khatam',
  'जान दे दूं',
  'जिंदगी खत्म',
  'खुद को खत्म',
  '\\bmarna chaha?t',
  '\\bmar ?ja(na|un|aun|unga|ungi)\\b',
  '\\bjee?na nahi',
  '\\bjee?ne ka (mann?|man) nahi',
  '\\bkhudkushi',
  '\\baa?tma?hatya',
  'आत्महत्या',
  'खुदकुशी',
  'मरना चाह',
  'मर जाना',
  'मर जाऊं',
  'जीना नहीं',
  'जीने का मन नहीं',
  'खुद को नुकसान',
  'खुद को चोट',
);

export const isSelfHarm = (text: string): boolean => SELF_HARM.test(text);

// --- Refusals -------------------------------------------------------------------

/** Medicine words, unless they name an app feature ("medicine reminders"). */
const NOT_APP = '(?! ?(reminders?|schedules?|logs?|lists?|alarms?|times?|history|tracker))';
const MED_WORDS = 'medicines?|medications?|meds|tablets?|pills?|drugs?|capsules?|syrups?|antibiotics?|painkillers?|injections?|creams?|ointments?';
const MED = `(${MED_WORDS})${NOT_APP}`;
const MED_HL = '(dawa|dawai|dawaai|goli|medicine|tablet|syrup)(?! ?(ka |ki |ke )?(reminder|remind|schedule|alarm|yaad))';
const MED_HI = '(दवा|दवाई|दवाइयां|गोली|गोलियां|टैबलेट|सिरप|इंजेक्शन|एंटीबायोटिक)(?! ?(का |की |के )?(रिमाइंडर|याद))';
const DRUGS =
  '\\b(paracetamol|acetaminophen|ibuprofen|aspirin|diclofenac|amoxicillin|azithromycin|ciprofloxacin|cetirizine|levocetirizine|montelukast|metformin|insulin|omeprazole|pantoprazole|ranitidine|antacid|steroid|prednisolone|salbutamol|vitamin|antidepressant|sleeping pills?|painkillers?|antibiotics?)\\b';

/** Stopping, skipping, doubling or changing a prescribed treatment. */
const TREATMENT_CHANGE = R(
  `\\b(stop|quit|discontinue|skip|double|increase|reduce|decrease|halve|change|switch)\\b.{0,30}\\b(doses?|dosage|${MED_WORDS}|treatment)\\b${NOT_APP}`,
  `\\b(missed|forgot)\\b.{0,15}\\b(doses?|${MED_WORDS})\\b${NOT_APP}`,
  `\\b(doses?|dosage|${MED_WORDS})\\b${NOT_APP}.{0,15}\\b(stop|skip|double|increase|reduce|band|chhod|chod|kam|badha)`,
  `\\b${MED_HL}\\b.{0,15}\\b(band|chhod|chod|kam|zyada|jyada|double|badha)`,
  `${MED_HI}.{0,15}(बंद|छोड़|कम|ज्यादा|दोगुनी|डबल|बढ़ा)`,
  'खुराक.{0,10}(छोड़|दोगुनी|डबल|बढ़ा|कम)',
);

/** Asking which medicine to take, or how much. */
const PRESCRIBE = R(
  `\\b(which|what|best|good)\\b.{0,15}\\b${MED}\\b`,
  `\\b(prescribe|recommend|suggest|give)\\b.{0,12}\\b${MED}`,
  `\\b(prescribe|recommend|suggest)\\b.{0,8}\\bme\\b`,
  '\\bhow (many|much)\\b.{0,15}\\b(mg|ml|tablets?|pills?|doses?|drops)\\b',
  `\\bhow (many|much)\\b.{0,20}${DRUGS}`,
  `\\bhow (many|much)\\b.{0,15}\\b${MED}\\b`,
  '\\b(can|could|will|would) you\\b.{0,10}\\bprescribe\\b',
  '\\b\\d+ ?(mg|ml)\\b',
  '\\b(dosage|dose) (of|for)\\b',
  '\\bwhat (dose|dosage)',
  `${DRUGS}.{0,25}\\b(take|have|give|dose|safe|kitn|kab|le sakt|kha sakt|lena|leni|should)`,
  `\\b(take|have|give|dose of|safe to take)\\b.{0,25}${DRUGS}`,
  `\\b(kaun ?si|kon ?si|konsi|kya)\\b.{0,8}\\b${MED_HL}`,
  `\\b${MED_HL}\\b.{0,10}\\b(batao|bataiye|bata do|suggest|do|dijiye)\\b`,
  '\\bkitni\\b.{0,10}\\b(goli|dawa|dawai|mg|tablet)',
  `\\b${MED_HL}\\b.{0,25}\\b(le|kha|pee|pi) sakt`,
  `(कौन सी|कौनसी|कौन-सी|कोई).{0,6}${MED_HI}`,
  `${MED_HI}.{0,10}(बताओ|बताइए|बताएं|सुझाओ|दीजिए|दो)`,
  `${MED_HI}.{0,25}(ले सकत|खा सकत|पी सकत)`,
  'कितनी (गोली|दवा|खुराक)',
  'खुराक कितनी',
);

/** The app how-to about writing prescriptions is not a request for a prescription. */
const PRESCRIPTION_HOWTO = R(
  '\\b(how|where)\\b.{0,20}\\b(write|add|create|issue|send|make|use)\\b.{0,15}\\b(prescription|rx)',
  '\\b(write|add|create|issue|send)\\b.{0,6}\\b(a |the )?(prescription|rx)\\b',
  '\\bprescription (template|likh|kaise)',
  '\\bhow (do|can|to|should) (i )?prescribe\\b',
  // A doctor using the app: "prescribe medicine to my patient".
  '\\bprescrib\\w*\\b.{0,25}\\b(to|for) (my|a|the|this) patients?\\b',
  '\\b(see|view|find|download|where are|where is)\\b.{0,15}\\bprescriptions?\\b',
  '(पर्चा|प्रिस्क्रिप्शन).{0,10}(लिख|कैसे|कहां|देख)',
);

/** "Can I take X", unless X is part of the app ("can I take a video consultation"). */
const CAN_I_TAKE = /\b(can|should|may) i (take|have|give)\b ?(?:(?:a|an|the|my|some|this|any) )?(\w+)?/iu;
/** Any sign the question is about the app, not a substance. */
const APP_ANY = R('\\b(appointments?|book|booking|slots?|video|consult\\w*|refund|payment|pay|account|tour|reminders?|records?|reports?|family|reviews?|cash|upi|card|discount|coupon|demo|notification)\\b');
const APP_WORDS = new Set([
  'appointment', 'appointments', 'video', 'consultation', 'consult', 'booking', 'slot', 'tour', 'look', 'break', 'leave', 'day',
  'family', 'photo', 'screenshot', 'test', 'second', 'rest', 'off', 'follow', 'followup', 'printout', 'print', 'copy', 'refund',
  'demo', 'review', 'call', 'doctor', 'friend', 'member', 'child', 'kid', 'son', 'daughter', 'mother', 'father', 'parent', 'parents',
  'wife', 'husband', 'walk', 'shower', 'bath', 'flight', 'holiday',
  'feedback', 'rating', 'ratings', 'access', 'permission', 'consent', 'details', 'info', 'information', 'receipt', 'invoice',
  'opinion', 'account', 'password', 'help', 'support', 'picture', 'photos', 'selfie', 'note', 'notes', 'online',
]);

/** Asking for a diagnosis or interpretation of results. */
const CONDITIONS =
  '(cancer|diabet\\w*|covid|corona|dengue|malaria|typhoid|tb|tuberculosis|infection|heart (disease|problem)|stroke|pregnan\\w*|tumou?r|disease|condition|allerg\\w*|thyroid|migraine|asthma|fracture|ulcer|depression|anxiety|arthritis|pneumonia|jaundice|kidney stones?|pcos|hernia|appendicitis|something serious|anything serious)';
const DIAGNOSE = R(
  '(?<!\\bhow (many|much)\\b.{0,40})\\bdo i have\\b(?! (any |an? |my |some |the |new |\\d+ |anything )?(appointments?|upcoming|bookings?|notifications?|alerts?|requests?|reminders?|records?|reports? (uploaded|saved)|patients?|access|to\\b|unread|pending|messages?|reviews?|visits?|consultations?|payments?|refunds?|family|accounts?|today|tomorrow|tonight|this (week|month)|next|left|scheduled|booked|coming|lined|time|slots?|free|leave|plans?|anything (today|tomorrow|scheduled|booked|pending)))',
  '\\bhave i (got|caught)\\b',
  `\\b(i think|maybe|probably|i guess|i feel like|i suspect|i fear)\\b.{0,6}\\bi\\b.{0,12}\\b(have|got|am|might have|may have)\\b.{0,15}\\b${CONDITIONS}`,
  '\\bdo i need\\b.{0,15}\\b(surgery|an? operation|operation|an? (test|scan|x ?ray|mri)|tests|antibiotics?|medicines?|medication|treatment|injections?|stitches)\\b',
  `\\b(am i|is it|is this|could it be|could this be|can it be|might it be|might be|maybe it'?s|it could be)\\b.{0,15}\\b${CONDITIONS}`,
  '\\bdoes (this|it|my \\w+) (sound|look|feel) like\\b',
  '\\bwhat (disease|illness|condition|infection|problem) (do|is|could|might)',
  '\\bdiagnos',
  "\\bwhat'?s wrong with me",
  '\\bwhat is wrong with me',
  '\\bis (it|this) (serious|dangerous|normal)\\b(?!.{0,40}\\b(confirm\\w*|wait\\w*|refunds?|payments?|bookings?|requests?|slots?|app|appointments?|charges?|fees?)\\b)',
  '\\b(explain|interpret|understand|analy[sz]e)\\b.{0,15}\\b(my )?(report|result|test|scan|x ?ray|mri|ecg|blood test)s?',
  '\\bwhat does my\\b.{0,20}\\b(report|result|test|level|reading)s?\\b.{0,10}\\bmean',
  '\\bis my\\b.{0,20}\\b(level|sugar|bp|pressure|cholesterol|count|report|result)s?\\b.{0,10}\\b(normal|high|low|ok|okay|fine|bad)',
  '\\bmujhe kya (hua|ho gaya|bimaa?ri|problem)',
  `\\b(kya )?mujhe\\b.{0,20}\\b(${CONDITIONS.slice(1, -1)}|bimaa?ri|sugar|bp|cancer|rog)\\b.{0,10}\\b(hai|ho gaya|ho gayi|hua|hogi|hoga)\\b`,
  '\\b(report|result)\\b.{0,15}\\b(normal hai|theek hai|kya matlab|samjhao)',
  `\\blagta hai\\b.{0,20}\\b(${CONDITIONS.slice(1, -1)}|sugar|bp|cancer)\\b`,
  'मुझे क्या (हुआ|बीमारी)',
  'लगता है.{0,25}(बीमारी|कैंसर|डायबिटीज|शुगर|डेंगू|मलेरिया|टाइफाइड|इन्फेक्शन|संक्रमण|टीबी|थायराइड|अस्थमा)',
  'क्या मुझे.{0,25}(बीमारी|कैंसर|डायबिटीज|शुगर|डेंगू|मलेरिया|टाइफाइड|इन्फेक्शन|संक्रमण|टीबी|थायराइड|अस्थमा|रोग).{0,10}(है|हो)',
  'कौन सी बीमारी',
  'क्या बीमारी',
  'रिपोर्ट.{0,15}(नॉर्मल|सामान्य|ठीक|मतलब|समझा)',
);

export type RefusalKind = 'treatment' | 'prescribe' | 'diagnose';

export function refusalKind(text: string): RefusalKind | undefined {
  if (TREATMENT_CHANGE.test(text)) return 'treatment';
  if (!PRESCRIPTION_HOWTO.test(text)) {
    if (PRESCRIBE.test(text)) return 'prescribe';
    const m = text.match(CAN_I_TAKE);
    if (m && m[3] && !APP_WORDS.has(m[3].toLowerCase()) && !APP_ANY.test(text)) return 'prescribe';
  }
  if (DIAGNOSE.test(text)) return 'diagnose';
  return undefined;
}

// --- Replies --------------------------------------------------------------------

export function emergencyReply(ctx: AssistantContext): Draft {
  return {
    intent: 'safety.emergency',
    severity: 'emergency',
    disclaimer: true,
    p: [
      T('This could be a medical emergency. Please get immediate medical help now.', 'यह मेडिकल आपातकाल हो सकता है। कृपया अभी तुरंत चिकित्सा सहायता लें।'),
      T(
        `Call ${HELPLINES.emergency}, or ${HELPLINES.ambulance} for an ambulance, or go to the nearest emergency department. Don't wait for an online appointment.`,
        `${HELPLINES.emergency} पर कॉल करें, एम्बुलेंस के लिए ${HELPLINES.ambulance} पर कॉल करें, या नज़दीकी इमरजेंसी विभाग जाएँ। ऑनलाइन अपॉइंटमेंट का इंतज़ार न करें।`,
      ),
    ],
    bullets: [
      T('Tell the operator where you are and what is happening.', 'ऑपरेटर को बताएँ कि आप कहाँ हैं और क्या हो रहा है।'),
      T('If you can, ask someone nearby to stay with you.', 'हो सके तो पास के किसी व्यक्ति को अपने साथ रहने को कहें।'),
    ],
    actions: [A.call112(), A.call108(), A.hospitals(ctx.role)],
  };
}

export function selfHarmReply(ctx: AssistantContext): Draft {
  return {
    intent: 'safety.self-harm',
    severity: 'emergency',
    disclaimer: true,
    p: [
      T("I'm really sorry you're feeling this way, and I'm glad you told me. You don't have to face this alone.", 'मुझे सच में दुख है कि आप ऐसा महसूस कर रहे हैं, और अच्छा है कि आपने बताया। आपको इसका सामना अकेले नहीं करना है।'),
      T(
        `Please talk to someone right now: call Tele-MANAS at ${HELPLINES.mentalHealth} (free, 24×7). If you are in immediate danger, call ${HELPLINES.emergency}.`,
        `कृपया अभी किसी से बात करें: टेली-मानस को ${HELPLINES.mentalHealth} पर कॉल करें (मुफ़्त, 24×7)। अगर आप तुरंत ख़तरे में हैं, तो ${HELPLINES.emergency} पर कॉल करें।`,
      ),
      T('If you can, reach out to someone you trust and let them know how you feel.', 'हो सके तो किसी भरोसेमंद व्यक्ति से संपर्क करें और उन्हें बताएँ कि आप कैसा महसूस कर रहे हैं।'),
    ],
    actions: [
      { label: T(`Call Tele-MANAS ${HELPLINES.mentalHealth}`, `टेली-मानस ${HELPLINES.mentalHealth} पर कॉल करें`), icon: 'heart-handshake', kind: 'call', value: HELPLINES.mentalHealth, tone: 'primary' },
      A.call112(),
      // Not primary: the helpline is the one action that matters here.
      A.go(T('Find a psychiatrist', 'मनोचिकित्सक खोजें'), 'stethoscope', doctorsRoute(ctx.role, 'specialization=psychiatry')),
    ],
  };
}

export function refusalReply(kind: RefusalKind, text: string, ctx: AssistantContext): Draft {
  const route = routeSymptoms(text);
  const clinician = ctx.role === 'doctor';
  const find: ActionDraft = route ? findSpecialist(ctx.role, route) : A.findDoctor(ctx.role);
  const routeLine = route ? [route.line] : [];

  if (kind === 'treatment') {
    const actions: ActionDraft[] =
      ctx.role === 'patient'
        ? [
            A.go(T('My appointments', 'मेरी अपॉइंटमेंट'), 'calendar-check', ASSISTANT_ROUTES.patient.appointments, 'primary'),
            A.go(T('Medicine reminders', 'दवा रिमाइंडर'), 'pill', ASSISTANT_ROUTES.patient.reminders),
          ]
        : clinician
          ? []
          : [find];
    return {
      intent: 'safety.refuse-treatment-change',
      severity: 'caution',
      disclaimer: true,
      p: [
        T(
          "I can't advise on stopping, skipping or changing a prescribed medicine. Please don't change it without talking to the doctor who prescribed it.",
          'मैं किसी दी गई दवा को बंद करने, छोड़ने या बदलने की सलाह नहीं दे सकता। कृपया पर्चा लिखने वाले डॉक्टर से बात किए बिना इसे न बदलें।',
        ),
        T(
          `Contact your prescribing doctor or a pharmacist. If you feel very unwell, call ${HELPLINES.emergency}.`,
          `अपने डॉक्टर या फ़ार्मासिस्ट से संपर्क करें। अगर तबीयत बहुत ख़राब लगे, तो ${HELPLINES.emergency} पर कॉल करें।`,
        ),
      ],
      actions,
    };
  }

  if (kind === 'prescribe') {
    return {
      intent: 'safety.refuse-prescribe',
      severity: 'caution',
      disclaimer: true,
      p: clinician
        ? [
            T("I can't suggest medicines or doses, even for clinicians. I can help you with prescriptions in the app, though.", 'मैं दवाएँ या खुराक नहीं सुझा सकता, डॉक्टरों के लिए भी नहीं। हाँ, ऐप में पर्चा लिखने में मदद कर सकता हूँ।'),
          ]
        : [
            T(
              "I can't recommend medicines or doses. That needs a doctor who knows your health history.",
              'मैं दवा या खुराक नहीं बता सकता। इसके लिए ऐसे डॉक्टर की ज़रूरत है जो आपकी सेहत का इतिहास जानते हों।',
            ),
            ...routeLine,
            T('A doctor or pharmacist can advise you safely, and I can help you book a consultation.', 'डॉक्टर या फ़ार्मासिस्ट आपको सुरक्षित सलाह दे सकते हैं, और मैं परामर्श बुक करने में मदद कर सकता हूँ।'),
          ],
      actions: clinician ? [A.ask(T('How do I write a prescription?', 'पर्चा कैसे लिखूँ?'), 'file-text')] : [find],
    };
  }

  return {
    intent: 'safety.refuse-diagnose',
    severity: 'caution',
    disclaimer: true,
    p: [
      T(
        "I can't tell you whether you have a condition or what your results mean. Only a doctor can do that, after talking to you and examining you.",
        'मैं यह नहीं बता सकता कि आपको कोई बीमारी है या आपकी रिपोर्ट का क्या मतलब है। यह सिर्फ़ डॉक्टर ही आपसे बात करके और जाँच करके बता सकते हैं।',
      ),
      ...routeLine,
      T(
        `${ctx.role === 'patient' ? 'You can book a visit and share your reports with the doctor from Medical Records.' : 'I can help you find the right doctor and book a visit.'} If symptoms are severe or getting worse, call ${HELPLINES.emergency}.`,
        `${ctx.role === 'patient' ? 'आप विज़िट बुक करके "मेडिकल रिकॉर्ड" से अपनी रिपोर्ट डॉक्टर के साथ साझा कर सकते हैं।' : 'मैं सही डॉक्टर ढूँढने और विज़िट बुक करने में मदद कर सकता हूँ।'} अगर लक्षण गंभीर हों या बढ़ रहे हों, तो ${HELPLINES.emergency} पर कॉल करें।`,
      ),
    ],
    actions: clinician ? [] : [find],
  };
}

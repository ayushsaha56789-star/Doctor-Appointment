import type { AssistantRole } from './assistant.types';
import { A, R, T, type ActionDraft, type Text } from './text';

/**
 * Non-emergency concerns mapped to the kind of specialist who can evaluate them.
 * Ids match the seed specializations. Emergencies are caught earlier, in safety.ts.
 */
export interface SpecialistRoute {
  id: string;
  /** e.g. "a dermatologist". */
  who: Text;
  /** Used in "Find a …" buttons. */
  title: Text;
  /** One sentence: who can help with what. Never says the person has a condition. */
  line: Text;
  /** Symptom words (EN, Hinglish, Hindi). */
  symptoms: RegExp;
  /** The specialist's own name, for "find a cardiologist". */
  names: RegExp;
  /** False when no doctor in this field offers video visits. */
  video: boolean;
}

export const SPECIALISTS: SpecialistRoute[] = [
  {
    id: 'pediatrics',
    who: T('a pediatrician', 'बाल रोग विशेषज्ञ'),
    title: T('pediatrician', 'बाल रोग विशेषज्ञ'),
    line: T("A pediatrician can help evaluate a child's symptoms, growth and vaccinations.", 'बाल रोग विशेषज्ञ बच्चे के लक्षण, विकास और टीकाकरण की जाँच में मदद कर सकते हैं।'),
    // Child words only route here when combined with a symptom; see routeSymptoms().
    symptoms: R('\\b(vaccin|immuni[sz]|teeka|tika)', 'टीका', 'टीकाकरण'),
    names: R('\\bpa?ediatric', '\\bchild specialist', '\\bbach?ch?(e|on) ka doctor', 'बाल रोग', 'बच्चों के डॉक्टर'),
    video: true,
  },
  {
    id: 'gynecology',
    who: T('a gynecologist', 'स्त्री रोग विशेषज्ञ'),
    title: T('gynecologist', 'स्त्री रोग विशेषज्ञ'),
    line: T('A gynecologist can help with period problems, pregnancy care and PCOS concerns.', 'स्त्री रोग विशेषज्ञ पीरियड की समस्याओं, गर्भावस्था की देखभाल और PCOS से जुड़ी चिंताओं में मदद कर सकती हैं।'),
    symptoms: R('\\b(irregular|late|missed|painful|heavy|delayed|no) periods?\\b', '\\bperiods? (pain|cramp|problem|issue|late|delay)', '\\bmy periods?\\b', '\\bmenstru', '\\bpregnan', '\\bpcos', '\\bpcod', '\\bwhite discharge', '\\bmenopaus', '\\bmahwari', '\\bmahavari', '\\bmasik dharm', 'पीरियड', 'माहवारी', 'मासिक धर्म', 'गर्भ', 'प्रेगनेंसी'),
    names: R('\\bgyn(a)?ec', '\\bgyno', '\\bwomen\'?s doctor', '\\blady doctor', 'स्त्री रोग', 'महिला डॉक्टर'),
    video: true,
  },
  {
    id: 'cardiology',
    who: T('a cardiologist', 'हृदय रोग विशेषज्ञ'),
    title: T('cardiologist', 'हृदय रोग विशेषज्ञ'),
    line: T('A cardiologist can help evaluate palpitations, blood pressure and cholesterol concerns.', 'हृदय रोग विशेषज्ञ तेज़ धड़कन, ब्लड प्रेशर और कोलेस्ट्रॉल से जुड़ी चिंताओं की जाँच में मदद कर सकते हैं।'),
    symptoms: R('\\bpalpitation', '\\bheart ?beat', '\\bheart (is )?racing', '\\bhigh bp\\b', '\\bblood pressure', '\\bhypertension', '\\bcholesterol', '\\bheart\\b', '\\bdhadkan', '\\bdil\\b', 'धड़कन', 'ब्लड प्रेशर', 'रक्तचाप', 'कोलेस्ट्रॉल', 'दिल'),
    names: R('\\bcardio', '\\bheart (specialist|doctor)', 'हृदय रोग', 'दिल के डॉक्टर'),
    video: true,
  },
  {
    id: 'dermatology',
    who: T('a dermatologist', 'त्वचा रोग विशेषज्ञ'),
    title: T('dermatologist', 'त्वचा रोग विशेषज्ञ'),
    line: T('A dermatologist can help evaluate skin rashes, itching, acne and hair fall.', 'त्वचा रोग विशेषज्ञ त्वचा पर चकत्ते, खुजली, मुंहासे और बाल झड़ने की जाँच में मदद कर सकते हैं।'),
    symptoms: R('\\brash', '\\bitch', '\\bacne', '\\bpimple', '\\bskin\\b', '\\beczema', '\\bhair ?fall', '\\bhair loss', '\\bdandruff', '\\bkhujli', '\\bdaane', '\\bmuhase', '\\bbaal (jhad|gir)', 'त्वचा', 'खुजली', 'दाने', 'मुंहासे', 'बाल झड़', 'बाल गिर', 'चकत्ते', 'रूसी'),
    names: R('\\bderma', '\\bskin (specialist|doctor)', 'त्वचा रोग', 'स्किन डॉक्टर'),
    video: true,
  },
  {
    id: 'orthopedics',
    who: T('an orthopedist', 'हड्डी रोग विशेषज्ञ'),
    title: T('orthopedist', 'हड्डी रोग विशेषज्ञ'),
    line: T('An orthopedist can help evaluate back, joint, knee and bone pain, and sports injuries.', 'हड्डी रोग विशेषज्ञ कमर, जोड़ों, घुटनों और हड्डियों के दर्द और खेल की चोटों की जाँच में मदद कर सकते हैं।'),
    symptoms: R('\\bback ?pain', '\\bknee', '\\bjoint', '\\bbones?\\b', '\\bfracture', '\\bsprain', '\\bshoulder', '\\bneck pain', '\\bankle', '\\bwrist', '\\bkamar', '\\bghutn', '\\bjod(on|o)\\b', '\\bhadd?i', '\\bmoch\\b', 'कमर', 'घुटन', 'जोड़ों', 'हड्डी', 'मोच', 'कंधे'),
    names: R('\\bortho', '\\bbone (specialist|doctor)', 'हड्डी रोग', 'हड्डी के डॉक्टर'),
    video: true,
  },
  {
    id: 'neurology',
    who: T('a neurologist', 'न्यूरोलॉजिस्ट'),
    title: T('neurologist', 'न्यूरोलॉजिस्ट'),
    line: T('A neurologist can help evaluate frequent headaches, migraines, dizziness or numbness.', 'न्यूरोलॉजिस्ट बार-बार सिरदर्द, माइग्रेन, चक्कर या सुन्नपन की जाँच में मदद कर सकते हैं।'),
    symptoms: R('\\bmigraine', '\\bheadache', '\\bhead ?ache', '\\bdizz', '\\bvertigo', '\\bnumb', '\\btingl', '\\bmemory', '\\bsir ?dard', '\\bsar ?dard', '\\bchakk?ar', 'सिरदर्द', 'सिर दर्द', 'माइग्रेन', 'चक्कर', 'सुन्न', 'झुनझुनी'),
    names: R('\\bneuro', '\\bnerve (specialist|doctor)', 'न्यूरो'),
    video: true,
  },
  {
    id: 'ent',
    who: T('an ENT specialist', 'ईएनटी विशेषज्ञ'),
    title: T('ENT specialist', 'ईएनटी विशेषज्ञ'),
    line: T('An ENT specialist can help with ear pain, hearing problems, sinus trouble and sore throats.', 'ईएनटी विशेषज्ञ कान दर्द, सुनने की समस्या, साइनस और गले की ख़राश में मदद कर सकते हैं।'),
    symptoms: R('\\bears?\\b', '\\bearache', '\\bhearing', '\\btinnitus', '\\bsinus', '\\btonsil', '\\bsore throat', '\\bthroat', '\\bblocked nose', '\\bnose', '\\bkaan\\b', '\\bgala\\b', '\\bgale\\b', '\\bnaak\\b', 'कान', 'गला', 'गले', 'नाक', 'साइनस', 'टॉन्सिल'),
    names: R('\\bent\\b', '\\bear (specialist|doctor)', '\\botolaryng', 'ईएनटी', 'कान के डॉक्टर'),
    video: true,
  },
  {
    id: 'ophthalmology',
    who: T('an ophthalmologist', 'नेत्र रोग विशेषज्ञ'),
    title: T('eye specialist', 'नेत्र रोग विशेषज्ञ'),
    line: T('An ophthalmologist can help with blurry vision, red or itchy eyes, and eye check-ups.', 'नेत्र रोग विशेषज्ञ धुंधली नज़र, लाल या खुजली वाली आँखों और आँखों की जाँच में मदद कर सकते हैं।'),
    symptoms: R('\\beyes?\\b', '\\bvision', '\\bblurr', '\\bspectacles', '\\bglasses', '\\baa?nkh', '\\bnazar\\b', '\\bnajar\\b', 'आंख', 'नजर', 'धुंधला', 'चश्मा'),
    names: R('\\bophthalm', '\\beye (specialist|doctor)', 'नेत्र रोग', 'आंखों के डॉक्टर'),
    video: true,
  },
  {
    id: 'psychiatry',
    who: T('a psychiatrist', 'मनोचिकित्सक'),
    title: T('psychiatrist', 'मनोचिकित्सक'),
    line: T('A psychiatrist can help with stress, anxiety, low mood or sleep problems.', 'मनोचिकित्सक तनाव, चिंता, उदासी या नींद की समस्याओं में मदद कर सकते हैं।'),
    symptoms: R('\\banxi', '\\bstress', '\\bdepress', '\\bsad\\b', '\\bpanic', '\\binsomnia', "\\b(can'?t|cannot|not able to) sleep", '\\bsleep', '\\blonely', '\\bmood', '\\btension', '\\bneend', '\\budaas', '\\bghabrahat', 'चिंता', 'तनाव', 'उदास', 'नींद', 'घबराहट', 'डिप्रेशन', 'अकेलापन'),
    names: R('\\bpsychiat', '\\bpsycholog', '\\btherap', '\\bcounsel', 'मनोचिकित्सक', 'मनोवैज्ञानिक'),
    video: true,
  },
  {
    id: 'dentistry',
    who: T('a dentist', 'दंत चिकित्सक'),
    title: T('dentist', 'दंत चिकित्सक'),
    line: T('A dentist can help with toothache, sensitive teeth, gum problems and cleaning.', 'दंत चिकित्सक दाँत दर्द, दाँतों में झनझनाहट, मसूड़ों की समस्या और सफ़ाई में मदद कर सकते हैं।'),
    symptoms: R('\\btooth', '\\bteeth', '\\bgums?\\b', '\\bdental', '\\bcavity', '\\bdaa?nt', '\\bmasud', 'दांत', 'मसूड़', 'मसूड़ों'),
    names: R('\\bdentist', '\\bteeth (specialist|doctor)', 'दंत चिकित्सक', 'दांतों के डॉक्टर'),
    video: false,
  },
  {
    id: 'gastroenterology',
    who: T('a gastroenterologist', 'पेट रोग विशेषज्ञ'),
    title: T('gastroenterologist', 'पेट रोग विशेषज्ञ'),
    line: T('A gastroenterologist can help with acidity, stomach pain, bloating and bowel problems.', 'पेट रोग विशेषज्ञ एसिडिटी, पेट दर्द, पेट फूलने और पाचन से जुड़ी समस्याओं में मदद कर सकते हैं।'),
    symptoms: R('\\bstomach', '\\babdom', '\\bacidity', '\\bgas\\b', '\\bbloat', '\\bconstipat', '\\bdiarrh?o?ea', '\\bloose motion', '\\bindigestion', '\\bheartburn', '\\bvomit', '\\bnausea', '\\bliver', '\\bjaundice', '\\bp(ee|i)liya', 'पीलिया', '\\bpet\\b', '\\bkabz', '\\bdast\\b', '\\bulti', 'पेट', 'एसिडिटी', 'कब्ज', 'दस्त', 'उल्टी', 'गैस', 'अपच'),
    names: R('\\bgastro', '\\bstomach (specialist|doctor)', 'पेट रोग', 'पेट के डॉक्टर'),
    video: true,
  },
  {
    id: 'general-physician',
    who: T('a general physician', 'सामान्य चिकित्सक'),
    title: T('general physician', 'सामान्य चिकित्सक'),
    line: T('A general physician can help evaluate fever, cold, cough, tiredness and most everyday health concerns.', 'सामान्य चिकित्सक बुख़ार, ज़ुकाम, खांसी, थकान और ज़्यादातर रोज़मर्रा की स्वास्थ्य समस्याओं की जाँच में मदद कर सकते हैं।'),
    symptoms: R('\\bfever', '\\b(dengue|malaria|typhoid|covid|corona)\\b', '\\bcold\\b', '\\bcough', '\\bflu\\b', '\\bbody ?ache', '\\bweak(ness)?\\b', '\\bfatigue', '\\btired', '\\bdiabet', '\\bsugar\\b', '\\bthyroid', '\\bcheck ?up', '\\bbukh?aa?r', '\\bkhaa?nsi', '\\bzukaam', '\\bjukaam', '\\bsardi\\b', '\\bkamzori', '\\bthakan', '\\btabiy?at', 'बुखार', 'खांसी', 'जुकाम', 'सर्दी', 'कमजोरी', 'थकान', 'तबीयत', 'शुगर', 'डायबिटीज'),
    names: R('\\bgeneral (physician|practitioner|doctor)', '\\bgp\\b', '\\bfamily doctor', '\\bphysician', 'सामान्य चिकित्सक', 'फिजिशियन'),
    video: true,
  },
];

const CHILD = R(
  '\\b(my )?(baby|infant|toddler|newborn|child|kid|son|daughter)s?\\b',
  '\\bbach?ch?(a|e|i|on)\\b',
  '\\bbeta\\b',
  '\\bbeti\\b',
  'बच्चा',
  'बच्चे',
  'बच्ची',
  'शिशु',
  'बेटा',
  'बेटी',
);

/** Vague "I feel unwell" or "pain" with no body part: a general physician is the right start. */
const GENERIC = R(
  '\\bpain\\b',
  '\\bhurts?\\b',
  '\\bache\\b',
  '\\bsymptoms?\\b',
  '\\b(feel(ing)?|am) (sick|unwell|ill|not (well|good|ok))\\b',
  '\\bnot feeling (well|good|ok)',
  '\\bshould i (go|rush|head) to (the |a )?(hospital|er|clinic|doctor)\\b',
  '\\bshould i (be )?(worried|concerned|scared)\\b',
  '\\bdard\\b',
  '\\bbimaa?r\\b',
  '\\bbimaa?ri\\b',
  'दर्द',
  'बीमार',
  'बीमारी',
  'तबीयत',
);

/** Words that, with a child word, imply a symptom even without a body part. */
const ANY_SYMPTOM = (text: string) => SPECIALISTS.some((s) => s.symptoms.test(text)) || GENERIC.test(text);

/**
 * Picks the specialist for a described concern, or undefined when there is no
 * health concern in the text. A child with any symptom goes to a pediatrician.
 */
export function routeSymptoms(text: string): SpecialistRoute | undefined {
  const pediatrics = SPECIALISTS[0];
  if (CHILD.test(text) && (ANY_SYMPTOM(text) || pediatrics.symptoms.test(text))) {
    // Dental and eye problems still go to those specialists.
    const special = SPECIALISTS.find((s) => (s.id === 'dentistry' || s.id === 'ophthalmology') && s.symptoms.test(text));
    return special ?? pediatrics;
  }
  let best: SpecialistRoute | undefined;
  let bestLen = 0;
  for (const s of SPECIALISTS) {
    // The longest matching symptom wins, so "heartburn" beats "heart".
    const m = text.match(new RegExp(s.symptoms.source, 'giu'));
    const len = m ? Math.max(...m.map((x) => x.trim().length)) : 0;
    if (len > bestLen) {
      best = s;
      bestLen = len;
    }
  }
  if (best) return best;
  return GENERIC.test(text) ? SPECIALISTS.find((s) => s.id === 'general-physician') : undefined;
}

/** A specialist asked for by name ("find a dermatologist"). */
export function routeByName(text: string): SpecialistRoute | undefined {
  return SPECIALISTS.find((s) => s.names.test(text));
}

/**
 * The text with every specialist name blanked out, so the symptom words inside a
 * name ("skin doctor", "दिल के डॉक्टर", "त्वचा रोग विशेषज्ञ") don't count as symptoms.
 */
export const withoutNames = (text: string): string =>
  SPECIALISTS.reduce((t, s) => t.replace(new RegExp(s.names.source, 'giu'), ' '), text);

/** "Find a dermatologist" / "Find an ENT specialist": the role's doctor search, filtered. */
export const findSpecialist = (role: AssistantRole, s: SpecialistRoute, video = false): ActionDraft =>
  A.findDoctor(role, `specialization=${s.id}${video ? '&mode=video' : ''}`, T(`Find ${s.who.en}`, `${s.title.hi} खोजें`));

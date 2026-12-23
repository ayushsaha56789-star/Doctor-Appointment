package com.mediease.assist;

import static com.mediease.assist.Rx.R;
import static com.mediease.assist.Rx.T;
import static com.mediease.assist.Rx.test;

import com.mediease.assist.Draft.ActionDraft;
import com.mediease.common.api.L10n;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Non-emergency concerns mapped to the kind of specialist who can evaluate them, the app's
 * {@code engine/symptoms.ts}. Ids match the seeded specializations. Emergencies are caught
 * earlier, in {@link Safety}.
 */
final class Symptoms {

    /**
     * @param who      e.g. "a dermatologist"
     * @param title    used in "Find a …" buttons
     * @param line     one sentence: who can help with what; never says the person has a condition
     * @param symptoms symptom words (English, Hinglish, Hindi)
     * @param names    the specialist's own name, for "find a cardiologist"
     * @param video    false when no doctor in this field offers video visits
     */
    record Specialist(String id, L10n who, L10n title, L10n line, Pattern symptoms, Pattern names, boolean video) {
    }

    static final List<Specialist> SPECIALISTS = List.of(
            new Specialist("pediatrics",
                    T("a pediatrician", "बाल रोग विशेषज्ञ"),
                    T("pediatrician", "बाल रोग विशेषज्ञ"),
                    T("A pediatrician can help evaluate a child's symptoms, growth and vaccinations.", "बाल रोग विशेषज्ञ बच्चे के लक्षण, विकास और टीकाकरण की जाँच में मदद कर सकते हैं।"),
                    // Child words only route here when combined with a symptom; see routeSymptoms().
                    R("\\b(vaccin|immuni[sz]|teeka|tika)", "टीका", "टीकाकरण"),
                    R("\\bpa?ediatric", "\\bchild specialist", "\\bbach?ch?(e|on) ka doctor", "बाल रोग", "बच्चों के डॉक्टर"),
                    true),
            new Specialist("gynecology",
                    T("a gynecologist", "स्त्री रोग विशेषज्ञ"),
                    T("gynecologist", "स्त्री रोग विशेषज्ञ"),
                    T("A gynecologist can help with period problems, pregnancy care and PCOS concerns.", "स्त्री रोग विशेषज्ञ पीरियड की समस्याओं, गर्भावस्था की देखभाल और PCOS से जुड़ी चिंताओं में मदद कर सकती हैं।"),
                    R("\\b(irregular|late|missed|painful|heavy|delayed|no) periods?\\b", "\\bperiods? (pain|cramp|problem|issue|late|delay)", "\\bmy periods?\\b", "\\bmenstru", "\\bpregnan", "\\bpcos", "\\bpcod", "\\bwhite discharge", "\\bmenopaus", "\\bmahwari", "\\bmahavari", "\\bmasik dharm", "पीरियड", "माहवारी", "मासिक धर्म", "गर्भ", "प्रेगनेंसी"),
                    R("\\bgyn(a)?ec", "\\bgyno", "\\bwomen'?s doctor", "\\blady doctor", "स्त्री रोग", "महिला डॉक्टर"),
                    true),
            new Specialist("cardiology",
                    T("a cardiologist", "हृदय रोग विशेषज्ञ"),
                    T("cardiologist", "हृदय रोग विशेषज्ञ"),
                    T("A cardiologist can help evaluate palpitations, blood pressure and cholesterol concerns.", "हृदय रोग विशेषज्ञ तेज़ धड़कन, ब्लड प्रेशर और कोलेस्ट्रॉल से जुड़ी चिंताओं की जाँच में मदद कर सकते हैं।"),
                    R("\\bpalpitation", "\\bheart ?beat", "\\bheart (is )?racing", "\\bhigh bp\\b", "\\bblood pressure", "\\bhypertension", "\\bcholesterol", "\\bheart\\b", "\\bdhadkan", "\\bdil\\b", "धड़कन", "ब्लड प्रेशर", "रक्तचाप", "कोलेस्ट्रॉल", "दिल"),
                    R("\\bcardio", "\\bheart (specialist|doctor)", "हृदय रोग", "दिल के डॉक्टर"),
                    true),
            new Specialist("dermatology",
                    T("a dermatologist", "त्वचा रोग विशेषज्ञ"),
                    T("dermatologist", "त्वचा रोग विशेषज्ञ"),
                    T("A dermatologist can help evaluate skin rashes, itching, acne and hair fall.", "त्वचा रोग विशेषज्ञ त्वचा पर चकत्ते, खुजली, मुंहासे और बाल झड़ने की जाँच में मदद कर सकते हैं।"),
                    R("\\brash", "\\bitch", "\\bacne", "\\bpimple", "\\bskin\\b", "\\beczema", "\\bhair ?fall", "\\bhair loss", "\\bdandruff", "\\bkhujli", "\\bdaane", "\\bmuhase", "\\bbaal (jhad|gir)", "त्वचा", "खुजली", "दाने", "मुंहासे", "बाल झड़", "बाल गिर", "चकत्ते", "रूसी"),
                    R("\\bderma", "\\bskin (specialist|doctor)", "त्वचा रोग", "स्किन डॉक्टर"),
                    true),
            new Specialist("orthopedics",
                    T("an orthopedist", "हड्डी रोग विशेषज्ञ"),
                    T("orthopedist", "हड्डी रोग विशेषज्ञ"),
                    T("An orthopedist can help evaluate back, joint, knee and bone pain, and sports injuries.", "हड्डी रोग विशेषज्ञ कमर, जोड़ों, घुटनों और हड्डियों के दर्द और खेल की चोटों की जाँच में मदद कर सकते हैं।"),
                    R("\\bback ?pain", "\\bknee", "\\bjoint", "\\bbones?\\b", "\\bfracture", "\\bsprain", "\\bshoulder", "\\bneck pain", "\\bankle", "\\bwrist", "\\bkamar", "\\bghutn", "\\bjod(on|o)\\b", "\\bhadd?i", "\\bmoch\\b", "कमर", "घुटन", "जोड़ों", "हड्डी", "मोच", "कंधे"),
                    R("\\bortho", "\\bbone (specialist|doctor)", "हड्डी रोग", "हड्डी के डॉक्टर"),
                    true),
            new Specialist("neurology",
                    T("a neurologist", "न्यूरोलॉजिस्ट"),
                    T("neurologist", "न्यूरोलॉजिस्ट"),
                    T("A neurologist can help evaluate frequent headaches, migraines, dizziness or numbness.", "न्यूरोलॉजिस्ट बार-बार सिरदर्द, माइग्रेन, चक्कर या सुन्नपन की जाँच में मदद कर सकते हैं।"),
                    R("\\bmigraine", "\\bheadache", "\\bhead ?ache", "\\bdizz", "\\bvertigo", "\\bnumb", "\\btingl", "\\bmemory", "\\bsir ?dard", "\\bsar ?dard", "\\bchakk?ar", "सिरदर्द", "सिर दर्द", "माइग्रेन", "चक्कर", "सुन्न", "झुनझुनी"),
                    R("\\bneuro", "\\bnerve (specialist|doctor)", "न्यूरो"),
                    true),
            new Specialist("ent",
                    T("an ENT specialist", "ईएनटी विशेषज्ञ"),
                    T("ENT specialist", "ईएनटी विशेषज्ञ"),
                    T("An ENT specialist can help with ear pain, hearing problems, sinus trouble and sore throats.", "ईएनटी विशेषज्ञ कान दर्द, सुनने की समस्या, साइनस और गले की ख़राश में मदद कर सकते हैं।"),
                    R("\\bears?\\b", "\\bearache", "\\bhearing", "\\btinnitus", "\\bsinus", "\\btonsil", "\\bsore throat", "\\bthroat", "\\bblocked nose", "\\bnose", "\\bkaan\\b", "\\bgala\\b", "\\bgale\\b", "\\bnaak\\b", "कान", "गला", "गले", "नाक", "साइनस", "टॉन्सिल"),
                    R("\\bent\\b", "\\bear (specialist|doctor)", "\\botolaryng", "ईएनटी", "कान के डॉक्टर"),
                    true),
            new Specialist("ophthalmology",
                    T("an ophthalmologist", "नेत्र रोग विशेषज्ञ"),
                    T("eye specialist", "नेत्र रोग विशेषज्ञ"),
                    T("An ophthalmologist can help with blurry vision, red or itchy eyes, and eye check-ups.", "नेत्र रोग विशेषज्ञ धुंधली नज़र, लाल या खुजली वाली आँखों और आँखों की जाँच में मदद कर सकते हैं।"),
                    R("\\beyes?\\b", "\\bvision", "\\bblurr", "\\bspectacles", "\\bglasses", "\\baa?nkh", "\\bnazar\\b", "\\bnajar\\b", "आंख", "नजर", "धुंधला", "चश्मा"),
                    R("\\bophthalm", "\\beye (specialist|doctor)", "नेत्र रोग", "आंखों के डॉक्टर"),
                    true),
            new Specialist("psychiatry",
                    T("a psychiatrist", "मनोचिकित्सक"),
                    T("psychiatrist", "मनोचिकित्सक"),
                    T("A psychiatrist can help with stress, anxiety, low mood or sleep problems.", "मनोचिकित्सक तनाव, चिंता, उदासी या नींद की समस्याओं में मदद कर सकते हैं।"),
                    R("\\banxi", "\\bstress", "\\bdepress", "\\bsad\\b", "\\bpanic", "\\binsomnia", "\\b(can'?t|cannot|not able to) sleep", "\\bsleep", "\\blonely", "\\bmood", "\\btension", "\\bneend", "\\budaas", "\\bghabrahat", "चिंता", "तनाव", "उदास", "नींद", "घबराहट", "डिप्रेशन", "अकेलापन"),
                    R("\\bpsychiat", "\\bpsycholog", "\\btherap", "\\bcounsel", "मनोचिकित्सक", "मनोवैज्ञानिक"),
                    true),
            new Specialist("dentistry",
                    T("a dentist", "दंत चिकित्सक"),
                    T("dentist", "दंत चिकित्सक"),
                    T("A dentist can help with toothache, sensitive teeth, gum problems and cleaning.", "दंत चिकित्सक दाँत दर्द, दाँतों में झनझनाहट, मसूड़ों की समस्या और सफ़ाई में मदद कर सकते हैं।"),
                    R("\\btooth", "\\bteeth", "\\bgums?\\b", "\\bdental", "\\bcavity", "\\bdaa?nt", "\\bmasud", "दांत", "मसूड़", "मसूड़ों"),
                    R("\\bdentist", "\\bteeth (specialist|doctor)", "दंत चिकित्सक", "दांतों के डॉक्टर"),
                    false),
            new Specialist("gastroenterology",
                    T("a gastroenterologist", "पेट रोग विशेषज्ञ"),
                    T("gastroenterologist", "पेट रोग विशेषज्ञ"),
                    T("A gastroenterologist can help with acidity, stomach pain, bloating and bowel problems.", "पेट रोग विशेषज्ञ एसिडिटी, पेट दर्द, पेट फूलने और पाचन से जुड़ी समस्याओं में मदद कर सकते हैं।"),
                    R("\\bstomach", "\\babdom", "\\bacidity", "\\bgas\\b", "\\bbloat", "\\bconstipat", "\\bdiarrh?o?ea", "\\bloose motion", "\\bindigestion", "\\bheartburn", "\\bvomit", "\\bnausea", "\\bliver", "\\bjaundice", "\\bp(ee|i)liya", "पीलिया", "\\bpet\\b", "\\bkabz", "\\bdast\\b", "\\bulti", "पेट", "एसिडिटी", "कब्ज", "दस्त", "उल्टी", "गैस", "अपच"),
                    R("\\bgastro", "\\bstomach (specialist|doctor)", "पेट रोग", "पेट के डॉक्टर"),
                    true),
            new Specialist("general-physician",
                    T("a general physician", "सामान्य चिकित्सक"),
                    T("general physician", "सामान्य चिकित्सक"),
                    T("A general physician can help evaluate fever, cold, cough, tiredness and most everyday health concerns.", "सामान्य चिकित्सक बुख़ार, ज़ुकाम, खांसी, थकान और ज़्यादातर रोज़मर्रा की स्वास्थ्य समस्याओं की जाँच में मदद कर सकते हैं।"),
                    R("\\bfever", "\\b(dengue|malaria|typhoid|covid|corona)\\b", "\\bcold\\b", "\\bcough", "\\bflu\\b", "\\bbody ?ache", "\\bweak(ness)?\\b", "\\bfatigue", "\\btired", "\\bdiabet", "\\bsugar\\b", "\\bthyroid", "\\bcheck ?up", "\\bbukh?aa?r", "\\bkhaa?nsi", "\\bzukaam", "\\bjukaam", "\\bsardi\\b", "\\bkamzori", "\\bthakan", "\\btabiy?at", "बुखार", "खांसी", "जुकाम", "सर्दी", "कमजोरी", "थकान", "तबीयत", "शुगर", "डायबिटीज"),
                    R("\\bgeneral (physician|practitioner|doctor)", "\\bgp\\b", "\\bfamily doctor", "\\bphysician", "सामान्य चिकित्सक", "फिजिशियन"),
                    true));

    private static final Pattern CHILD = R(
            "\\b(my )?(baby|infant|toddler|newborn|child|kid|son|daughter)s?\\b",
            "\\bbach?ch?(a|e|i|on)\\b",
            "\\bbeta\\b",
            "\\bbeti\\b",
            "बच्चा",
            "बच्चे",
            "बच्ची",
            "शिशु",
            "बेटा",
            "बेटी");

    /** Vague "I feel unwell" or "pain" with no body part: a general physician is the right start. */
    private static final Pattern GENERIC = R(
            "\\bpain\\b",
            "\\bhurts?\\b",
            "\\bache\\b",
            "\\bsymptoms?\\b",
            "\\b(feel(ing)?|am) (sick|unwell|ill|not (well|good|ok))\\b",
            "\\bnot feeling (well|good|ok)",
            "\\bshould i (go|rush|head) to (the |a )?(hospital|er|clinic|doctor)\\b",
            "\\bshould i (be )?(worried|concerned|scared)\\b",
            "\\bdard\\b",
            "\\bbimaa?r\\b",
            "\\bbimaa?ri\\b",
            "दर्द",
            "बीमार",
            "बीमारी",
            "तबीयत");

    private Symptoms() {
    }

    private static Specialist byId(String id) {
        return SPECIALISTS.stream().filter(s -> s.id().equals(id)).findFirst().orElseThrow();
    }

    /** Words that, with a child word, imply a symptom even without a body part. */
    private static boolean anySymptom(String text) {
        return SPECIALISTS.stream().anyMatch(s -> test(s.symptoms(), text)) || test(GENERIC, text);
    }

    /**
     * The specialist for a described concern, or null when there is no health concern in the
     * text. A child with any symptom goes to a pediatrician.
     */
    static Specialist routeSymptoms(String text) {
        Specialist pediatrics = SPECIALISTS.getFirst();
        if (test(CHILD, text) && (anySymptom(text) || test(pediatrics.symptoms(), text))) {
            // Dental and eye problems still go to those specialists.
            return SPECIALISTS.stream()
                    .filter(s -> (s.id().equals("dentistry") || s.id().equals("ophthalmology")) && test(s.symptoms(), text))
                    .findFirst()
                    .orElse(pediatrics);
        }
        Specialist best = null;
        int bestLength = 0;
        for (Specialist s : SPECIALISTS) {
            // The longest matching symptom wins, so "heartburn" beats "heart".
            int length = Rx.longestMatch(s.symptoms(), text);
            if (length > bestLength) {
                best = s;
                bestLength = length;
            }
        }
        if (best != null) {
            return best;
        }
        return test(GENERIC, text) ? byId("general-physician") : null;
    }

    /** A specialist asked for by name ("find a dermatologist"), or null. */
    static Specialist routeByName(String text) {
        return SPECIALISTS.stream().filter(s -> test(s.names(), text)).findFirst().orElse(null);
    }

    /**
     * The text with every specialist name blanked out, so the symptom words inside a name
     * ("skin doctor", "दिल के डॉक्टर") don't count as symptoms.
     */
    static String withoutNames(String text) {
        String result = text;
        for (Specialist s : SPECIALISTS) {
            result = s.names().matcher(result).replaceAll(" ");
        }
        return result;
    }

    /** "Find a dermatologist" / "Find an ENT specialist": the role's doctor search, filtered. */
    static ActionDraft findSpecialist(String role, Specialist s, boolean video) {
        return Routes.findDoctor(role, "specialization=" + s.id() + (video ? "&mode=video" : ""),
                T("Find " + s.who().en(), s.title().hi() + " खोजें"));
    }

    static ActionDraft findSpecialist(String role, Specialist s) {
        return findSpecialist(role, s, false);
    }
}

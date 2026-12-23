package com.mediease.assist;

import static com.mediease.assist.AssistContext.ADMIN;
import static com.mediease.assist.AssistContext.DOCTOR;
import static com.mediease.assist.AssistContext.GUEST;
import static com.mediease.assist.AssistContext.PATIENT;
import static com.mediease.assist.Routes.LOGIN;
import static com.mediease.assist.Routes.SPECIALIZATIONS;
import static com.mediease.assist.Routes.ask;
import static com.mediease.assist.Routes.doctorsRoute;
import static com.mediease.assist.Routes.findDoctor;
import static com.mediease.assist.Routes.go;
import static com.mediease.assist.Routes.help;
import static com.mediease.assist.Routes.helpRoute;
import static com.mediease.assist.Routes.hospitals;
import static com.mediease.assist.Routes.login;
import static com.mediease.assist.Routes.register;
import static com.mediease.assist.Routes.settingsRoute;
import static com.mediease.assist.Routes.tour;
import static com.mediease.assist.Rx.R;
import static com.mediease.assist.Rx.T;
import static com.mediease.policy.Policies.BOOKING_WINDOW_DAYS;
import static com.mediease.policy.Policies.FREE_CANCEL_HOURS;
import static com.mediease.policy.Policies.LATE_CANCEL_REFUND_PERCENT;
import static com.mediease.policy.Policies.MAX_RESCHEDULES;
import static com.mediease.policy.Policies.PLATFORM_FEE;
import static com.mediease.policy.Policies.REQUEST_RESPONSE_HOURS;
import static com.mediease.policy.Policies.RESCHEDULE_CUTOFF_HOURS;
import static com.mediease.policy.Policies.REVIEW_WINDOW_DAYS;
import static com.mediease.policy.Policies.VIDEO_JOIN_EARLY_MINUTES;
import static java.util.stream.Collectors.joining;

import com.mediease.assist.Draft.ActionDraft;
import com.mediease.assist.Routes.Admin;
import com.mediease.assist.Routes.Doctor;
import com.mediease.assist.Routes.Patient;
import com.mediease.common.api.L10n;
import com.mediease.demo.DemoStatus;
import java.util.List;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * The how-to intents, the app's {@code engine/knowledge.ts}. The engine takes the FIRST intent,
 * in this order, whose pattern matches and whose roles include the user's role. Weak intents give
 * way to a described symptom ("book a doctor for my rash" goes to symptom routing).
 *
 * <p>The text is the app's, word for word, except where the server works differently: demo
 * accounts (the password is never sent), privacy and records (data is kept on the server, not in
 * the browser), account help (reset links are recorded, not emailed) and video (a live call, not a
 * simulation).
 */
final class Knowledge {

    /**
     * An intent.
     *
     * @param roles who may get it; empty for everyone
     * @param weak  gives way to a described symptom
     */
    record Intent(String id, Pattern match, Set<String> roles, boolean weak, Function<AssistContext, Draft> build) {

        boolean allows(String role) {
            return roles.isEmpty() || roles.contains(role);
        }

        Intent only(String... allowed) {
            return new Intent(id, match, Set.of(allowed), weak, build);
        }

        Intent asWeak() {
            return new Intent(id, match, roles, true, build);
        }
    }

    /** Suggestion chips, sent as messages when tapped. Every one must route to a real intent. */
    static final class S {
        static final L10n BOOK = T("How do I book an appointment?", "अपॉइंटमेंट कैसे बुक करूं?");
        static final L10n RESCHEDULE = T("How do I reschedule?", "समय कैसे बदलूं?");
        static final L10n CANCEL = T("How do I cancel?", "अपॉइंटमेंट कैसे रद्द करूं?");
        static final L10n REFUND = T("How do refunds work?", "रिफंड कैसे मिलता है?");
        static final L10n PAY = T("How do payments work?", "भुगतान कैसे होता है?");
        static final L10n VIDEO = T("How do video consultations work?", "वीडियो परामर्श कैसे होता है?");
        static final L10n RECORDS = T("How do I upload a report?", "रिपोर्ट कैसे अपलोड करूं?");
        static final L10n REMINDERS = T("Set a medicine reminder", "दवा का रिमाइंडर लगाएं");
        static final L10n FAMILY = T("How do I add a family member?", "परिवार का सदस्य कैसे जोड़ूं?");
        static final L10n NEXT = T("When is my next appointment?", "मेरी अगली अपॉइंटमेंट कब है?");
        static final L10n PRIVACY = T("Is my data safe?", "क्या मेरा डेटा सुरक्षित है?");
        static final L10n TOUR = T("Show me around", "ऐप का टूर दिखाओ");
        static final L10n DEMO = T("Which demo accounts can I use?", "कौन से डेमो खाते इस्तेमाल कर सकता हूं?");
        static final L10n RASH = T("Which doctor should I see for a skin rash?", "त्वचा पर दाने हों तो किस डॉक्टर को दिखाऊं?");
        static final L10n LANGUAGE = T("Change the language", "भाषा बदलें");
        static final L10n TODAY = T("How many appointments do I have today?", "आज मेरी कितनी अपॉइंटमेंट हैं?");
        static final L10n ACCEPT = T("How do I accept requests?", "अनुरोध कैसे स्वीकार करूं?");
        static final L10n PRESCRIBE = T("How do I write a prescription?", "पर्चा कैसे लिखूं?");
        static final L10n AVAILABILITY = T("Set my availability", "मेरी उपलब्धता सेट करें");
        static final L10n FOLLOWUPS = T("How do follow-ups work?", "फॉलो-अप कैसे काम करते हैं?");
        static final L10n APPROVALS = T("How many doctors are pending approval?", "कितने डॉक्टर मंजूरी के लिए बाकी हैं?");
        static final L10n ADD_DOCTOR = T("How do I add a doctor?", "डॉक्टर कैसे जोड़ूं?");
        static final L10n REPORTS = T("Show reports", "रिपोर्ट दिखाएं");
        static final L10n SUSPEND = T("How do I suspend a user?", "यूजर को निलंबित कैसे करूं?");

        /** Every chip, for the test that each one routes to an intent. */
        static final List<L10n> ALL = List.of(BOOK, RESCHEDULE, CANCEL, REFUND, PAY, VIDEO, RECORDS, REMINDERS, FAMILY,
                NEXT, PRIVACY, TOUR, DEMO, RASH, LANGUAGE, TODAY, ACCEPT, PRESCRIBE, AVAILABILITY, FOLLOWUPS, APPROVALS,
                ADD_DOCTOR, REPORTS, SUSPEND);

        private S() {
        }
    }

    /** Specialty chips under "Find a doctor". Each is a specialist's name, so tapping it opens that search. */
    static final List<L10n> SPECIALTY_CHIPS = List.of(
            T("General physician", "सामान्य चिकित्सक"),
            T("Dermatologist", "त्वचा रोग विशेषज्ञ"),
            T("Pediatrician", "बाल रोग विशेषज्ञ"),
            T("Gynecologist", "स्त्री रोग विशेषज्ञ"));

    /** Shown to guests when a feature needs an account. */
    private static final L10n LOGIN_LINE = T("Log in or create a free account to use this.",
            "इसके लिए लॉग इन करें या मुफ़्त खाता बनाएं।");

    private static final L10n LATE_CANCEL = LATE_CANCEL_REFUND_PERCENT == 0
            ? T("Later cancellations aren't refunded, so rescheduling may be better.",
                    "उसके बाद रद्द करने पर रिफंड नहीं मिलता, इसलिए समय बदलना बेहतर हो सकता है।")
            : T("Later cancellations get " + LATE_CANCEL_REFUND_PERCENT + "% of the consultation fee back.",
                    "उसके बाद रद्द करने पर परामर्श फ़ीस का " + LATE_CANCEL_REFUND_PERCENT + "% वापस मिलता है।");

    private static final L10n GO_TO_LOGIN = T("Go to login", "लॉगिन पेज");
    private static final L10n MY_APPOINTMENTS = T("My appointments", "मेरी अपॉइंटमेंट");
    private static final L10n APPOINTMENTS = T("Appointments", "अपॉइंटमेंट");
    private static final L10n OPEN_SETTINGS = T("Open Settings", "सेटिंग्स खोलें");

    private Knowledge() {
    }

    private static List<ActionDraft> needsLogin(AssistContext ctx) {
        return ctx.is(GUEST) ? List.of(login(), register()) : List.of();
    }

    private static List<ActionDraft> roleOnly(AssistContext ctx, String role, ActionDraft... actions) {
        return ctx.is(role) ? List.of(actions) : needsLogin(ctx);
    }

    private static Intent intent(String id, Pattern match, Function<AssistContext, Draft> build) {
        return new Intent(id, match, Set.of(), false, build);
    }

    // ---- Shared replies -----------------------------------------------------------------------

    private static Draft recordsHow(AssistContext ctx) {
        return Draft.of("records.how")
                .p(T("Go to Medical Records and choose Upload to add a report, scan or prescription. Prescriptions from your visits are saved there too.",
                                "\"मेडिकल रिकॉर्ड\" में जाएं और रिपोर्ट, स्कैन या पर्चा जोड़ने के लिए \"अपलोड\" चुनें। आपकी विज़िट के पर्चे भी वहीं सेव होते हैं।"),
                        T("To share, attach records while booking or from the record page. For this demo, files are kept in the MediEase server's database, so please use sample documents only.",
                                "साझा करने के लिए, बुकिंग के समय या रिकॉर्ड पेज से रिकॉर्ड जोड़ें। इस डेमो में फ़ाइलें MediEase सर्वर के डेटाबेस में रखी जाती हैं, इसलिए कृपया सिर्फ़ सैंपल दस्तावेज़ इस्तेमाल करें।"))
                .pIf(ctx.is(GUEST), LOGIN_LINE)
                .actions(roleOnly(ctx, PATIENT, go(T("Medical Records", "मेडिकल रिकॉर्ड"), "upload", Patient.RECORDS, "primary")))
                .suggestions(S.PRIVACY, S.BOOK);
    }

    /** Booking how-to for guests and patients. */
    private static Draft bookingHow(AssistContext ctx) {
        return Draft.of("booking.how")
                .p(T("Find a doctor, open their profile and pick a free slot, in person or by video. Then choose who the visit is for, add your reason and pay, all in a few steps.",
                                "डॉक्टर खोजें, उनकी प्रोफ़ाइल खोलें और खाली स्लॉट चुनें, क्लिनिक में या वीडियो पर। फिर चुनें कि विज़िट किसके लिए है, कारण लिखें और भुगतान करें, बस कुछ ही कदमों में।"),
                        T("You can book up to " + BOOKING_WINDOW_DAYS + " days ahead. Some doctors confirm each request themselves, within " + REQUEST_RESPONSE_HOURS + " hours.",
                                "आप " + BOOKING_WINDOW_DAYS + " दिन आगे तक बुक कर सकते हैं। कुछ डॉक्टर हर अनुरोध ख़ुद " + REQUEST_RESPONSE_HOURS + " घंटे के अंदर कन्फ़र्म करते हैं।"))
                .pIf(ctx.is(GUEST), T("You can browse doctors now and log in when you book.",
                        "आप अभी डॉक्टर देख सकते हैं और बुक करते समय लॉग इन कर सकते हैं।"))
                .actions(findDoctor(ctx.role()))
                .suggestions(S.VIDEO, S.PAY, S.RASH);
    }

    /** The seeded demo sign-ins. The shared password is in the README, never in a reply. */
    private static Draft demoAccounts(AssistContext ctx) {
        Draft draft = Draft.of("demo.accounts").suggestions(S.TOUR, S.PRIVACY);
        if (ctx.demoAccounts().isEmpty()) {
            return draft
                    .p(T("This server has no demo data loaded, so there are no demo accounts. Create a free account to try the app.",
                            "इस सर्वर पर डेमो डेटा लोड नहीं है, इसलिए कोई डेमो खाता नहीं है। ऐप आज़माने के लिए मुफ़्त खाता बनाएं।"))
                    .actions(register().withTone("primary"), go(GO_TO_LOGIN, "user-round", LOGIN));
        }
        String emails = ctx.demoAccounts().stream().map(DemoStatus.Account::email).collect(joining(", "));
        return draft
                .p(T("Try the app with the demo accounts " + emails + ". They all share one password, which is in the project's README.",
                                "ऐप को इन डेमो खातों से आज़माएं: " + emails + "। सभी का पासवर्ड एक ही है, जो प्रोजेक्ट की README फ़ाइल में दिया है।"),
                        T("Demo accounts are shared, so anything you change with one is saved on the server, where others using it can see it.",
                                "डेमो खाते साझा हैं, इसलिए उनसे किया गया हर बदलाव सर्वर पर सेव होता है, जहां उन्हें इस्तेमाल करने वाले दूसरे लोग भी उसे देख सकते हैं।"))
                .actions(go(GO_TO_LOGIN, "user-round", LOGIN));
    }

    private static Draft accountHelp(AssistContext ctx) {
        Draft draft = Draft.of("account.help");
        if (ctx.is(GUEST)) {
            draft.p(ctx.demoAccounts().isEmpty()
                                    ? T("Create an account with your name, email and a password.",
                                            "अपने नाम, ईमेल और पासवर्ड से खाता बनाएं।")
                                    : T("Create an account with your name, email and a password, or log in with a demo account.",
                                            "अपने नाम, ईमेल और पासवर्ड से खाता बनाएं, या किसी डेमो खाते से लॉग इन करें।"),
                            T("There's no OTP, because this demo never sends SMS or email. A password-reset link is recorded on the server instead of being emailed.",
                                    "कोई OTP नहीं आता, क्योंकि यह डेमो कभी एसएमएस या ईमेल नहीं भेजता। पासवर्ड रीसेट का लिंक ईमेल करने के बजाय सर्वर पर दर्ज किया जाता है।"))
                    .actions(login(), register());
        } else {
            String settings = settingsRoute(ctx.role());
            draft.p(T("You can change your password and account details in Settings.",
                                    "आप अपना पासवर्ड और खाते की जानकारी सेटिंग्स में बदल सकते हैं।"),
                            T("This demo never sends SMS, email or OTPs, so there's nothing to wait for.",
                                    "यह डेमो कभी एसएमएस, ईमेल या OTP नहीं भेजता, इसलिए किसी संदेश का इंतज़ार न करें।"))
                    .actions(go(OPEN_SETTINGS, "settings", settings == null ? LOGIN : settings));
        }
        return draft.suggestions(S.DEMO, S.PRIVACY);
    }

    private static Draft profileEdit(AssistContext ctx) {
        if (ctx.is(DOCTOR)) {
            return Draft.of("profile.edit")
                    .p(T("Update your photo, bio, qualifications, languages and fees in Profile. Patients see these details on your public profile.",
                            "\"प्रोफ़ाइल\" में अपनी फ़ोटो, परिचय, योग्यता, भाषाएं और फ़ीस अपडेट करें। मरीज़ ये जानकारी आपकी सार्वजनिक प्रोफ़ाइल पर देखते हैं।"))
                    .actions(go(T("Profile", "प्रोफ़ाइल"), "user-round", Doctor.PROFILE, "primary"));
        }
        if (ctx.is(ADMIN)) {
            return Draft.of("profile.edit")
                    .p(T("Your admin account details are in Settings.", "आपके एडमिन खाते की जानकारी सेटिंग्स में है।"))
                    .actions(go(OPEN_SETTINGS, "settings", Admin.SETTINGS, "primary"));
        }
        return Draft.of("profile.edit")
                .p(T("Update your phone, address, blood group, allergies and emergency contact in Profile. Doctors see these details when you book.",
                        "\"प्रोफ़ाइल\" में अपना फ़ोन, पता, ब्लड ग्रुप, एलर्जी और आपातकालीन संपर्क अपडेट करें। बुकिंग के समय डॉक्टर यह जानकारी देखते हैं।"))
                .pIf(ctx.is(GUEST), LOGIN_LINE)
                .actions(roleOnly(ctx, PATIENT, go(T("Profile", "प्रोफ़ाइल"), "user-round", Patient.PROFILE, "primary")))
                .suggestions(S.FAMILY);
    }

    private static Draft reschedule(AssistContext ctx) {
        Draft draft = Draft.of("appointments.reschedule");
        if (ctx.is(DOCTOR)) {
            return draft
                    .p(T("Patients reschedule their own visits from their appointment page.", "मरीज़ अपनी अपॉइंटमेंट के पेज से ख़ुद समय बदलते हैं।"),
                            T("To change your hours, update Availability or block a leave day.",
                                    "अपना समय बदलने के लिए \"उपलब्धता\" अपडेट करें या छुट्टी का दिन ब्लॉक करें।"))
                    .actions(go(T("Availability", "उपलब्धता"), "calendar-clock", Doctor.AVAILABILITY, "primary"))
                    .suggestions(S.AVAILABILITY);
        }
        return draft
                .p(T("Open the appointment and choose Reschedule to pick a new free slot. You can reschedule up to " + MAX_RESCHEDULES + " times, until " + RESCHEDULE_CUTOFF_HOURS + " hours before the visit.",
                                "अपॉइंटमेंट खोलें और नया खाली स्लॉट चुनने के लिए \"रीशेड्यूल\" दबाएं। आप विज़िट से " + RESCHEDULE_CUTOFF_HOURS + " घंटे पहले तक, अधिकतम " + MAX_RESCHEDULES + " बार समय बदल सकते हैं।"),
                        T("After that, you can cancel and book a new slot instead.", "उसके बाद, आप रद्द करके नया स्लॉट बुक कर सकते हैं।"))
                .pIf(ctx.is(GUEST), LOGIN_LINE)
                .actions(roleOnly(ctx, PATIENT, go(MY_APPOINTMENTS, "calendar-clock", Patient.APPOINTMENTS, "primary")))
                .suggestions(S.CANCEL, S.REFUND);
    }

    private static Draft cancel(AssistContext ctx) {
        if (ctx.is(DOCTOR)) {
            return Draft.of("appointments.cancel")
                    .p(T("To cancel a patient's visit, open it in Appointments and choose Cancel with a reason.",
                                    "किसी मरीज़ की विज़िट रद्द करने के लिए, उसे \"अपॉइंटमेंट\" में खोलें और कारण के साथ \"रद्द करें\" चुनें।"),
                            T("The patient is told in the app and gets a full (simulated) refund.",
                                    "मरीज़ को ऐप में सूचना मिलती है और पूरा (सिम्युलेटेड) रिफंड मिलता है।"))
                    .actions(go(APPOINTMENTS, "calendar-x", Doctor.APPOINTMENTS, "primary"))
                    .suggestions(S.AVAILABILITY);
        }
        if (ctx.is(ADMIN)) {
            return Draft.of("appointments.cancel")
                    .p(T("You can view or cancel any booking from Appointments. The patient and doctor are both told in the app.",
                            "आप \"अपॉइंटमेंट\" से कोई भी बुकिंग देख या रद्द कर सकते हैं। मरीज़ और डॉक्टर दोनों को ऐप में सूचना मिलती है।"))
                    .actions(go(APPOINTMENTS, "calendar-x", Admin.APPOINTMENTS, "primary"));
        }
        return Draft.of("appointments.cancel")
                .p(T("Open the appointment and choose Cancel. Cancel at least " + FREE_CANCEL_HOURS + " hours before for a full refund to the original payment method.",
                                "अपॉइंटमेंट खोलें और \"रद्द करें\" चुनें। पूरा रिफंड पाने के लिए कम से कम " + FREE_CANCEL_HOURS + " घंटे पहले रद्द करें, पैसा उसी तरीके में वापस आता है जिससे भुगतान किया था।"),
                        LATE_CANCEL)
                .pIf(ctx.is(GUEST), LOGIN_LINE)
                .actions(roleOnly(ctx, PATIENT, go(MY_APPOINTMENTS, "calendar-x", Patient.APPOINTMENTS, "primary")))
                .suggestions(S.RESCHEDULE, S.REFUND);
    }

    private static Draft payments(AssistContext ctx) {
        if (ctx.is(DOCTOR)) {
            return Draft.of("payments.how")
                    .p(T("Set your in-person and video fees in Profile. Patients pay your fee plus a ₹" + PLATFORM_FEE + " platform fee, and all payments in this demo are simulated.",
                            "\"प्रोफ़ाइल\" में क्लिनिक और वीडियो विज़िट की फ़ीस सेट करें। मरीज़ आपकी फ़ीस के साथ ₹" + PLATFORM_FEE + " प्लेटफ़ॉर्म फ़ीस देते हैं, और इस डेमो में सभी भुगतान सिम्युलेटेड हैं।"))
                    .actions(go(T("Profile", "प्रोफ़ाइल"), "credit-card", Doctor.PROFILE, "primary"));
        }
        if (ctx.is(ADMIN)) {
            return Draft.of("payments.how")
                    .p(T("Patients pay the doctor's fee plus a ₹" + PLATFORM_FEE + " platform fee, and every payment in this demo is simulated. Reports shows revenue and refunds over time.",
                            "मरीज़ डॉक्टर की फ़ीस के साथ ₹" + PLATFORM_FEE + " प्लेटफ़ॉर्म फ़ीस देते हैं, और इस डेमो में हर भुगतान सिम्युलेटेड है। \"रिपोर्ट\" में समय के साथ राजस्व और रिफंड दिखते हैं।"))
                    .actions(go(T("Reports", "रिपोर्ट"), "chart-column", Admin.REPORTS, "primary"));
        }
        return Draft.of("payments.how")
                .p(T("Each doctor's fee is on their profile, and every booking adds a ₹" + PLATFORM_FEE + " platform fee. Pay by UPI, card, net banking or wallet, or choose to pay later at the clinic.",
                                "हर डॉक्टर की फ़ीस उनकी प्रोफ़ाइल पर है, और हर बुकिंग में ₹" + PLATFORM_FEE + " प्लेटफ़ॉर्म फ़ीस जुड़ती है। UPI, कार्ड, नेट बैंकिंग या वॉलेट से भुगतान करें, या बाद में क्लिनिक पर भुगतान चुनें।"),
                        T("All payments are simulated, so no real money is charged. Your receipts are in Payments.",
                                "सभी भुगतान सिम्युलेटेड हैं, कोई असली पैसा नहीं लिया जाता। आपकी रसीदें \"भुगतान\" में हैं।"))
                .actions(roleOnly(ctx, PATIENT, go(T("Payments", "भुगतान"), "credit-card", Patient.PAYMENTS, "primary")))
                .suggestions(S.REFUND, S.BOOK);
    }

    private static Draft followUps(AssistContext ctx) {
        if (ctx.is(DOCTOR)) {
            return Draft.of("doctor.followups")
                    .p(T("Follow-ups lists patients whose suggested follow-up date is coming up or overdue. Set a follow-up date when you complete a consultation.",
                            "\"फॉलो-अप\" में वे मरीज़ दिखते हैं जिनकी फॉलो-अप तारीख़ पास है या निकल चुकी है। परामर्श पूरा करते समय फॉलो-अप की तारीख़ सेट करें।"))
                    .actions(go(T("Follow-ups", "फॉलो-अप"), "calendar-check", Doctor.FOLLOW_UPS, "primary"));
        }
        return Draft.of("appointments.follow-up")
                .p(T("If your doctor suggested a follow-up, you'll see the date on that past appointment. Book it with the same doctor like any other visit.",
                        "अगर डॉक्टर ने फॉलो-अप बताया है, तो उसकी तारीख़ पिछली अपॉइंटमेंट पर दिखेगी। उसे उसी डॉक्टर के साथ किसी भी दूसरी विज़िट की तरह बुक करें।"))
                .actions(roleOnly(ctx, PATIENT, go(MY_APPOINTMENTS, "calendar-check", Patient.APPOINTMENTS, "primary")))
                .suggestions(S.BOOK);
    }

    private static Draft doctorsProfile(AssistContext ctx) {
        if (ctx.is(DOCTOR)) {
            return Draft.of("doctor.reviews")
                    .p(T("Your reviews are under Reviews, where you can reply publicly to each one. You can report a review that breaks the rules, and an admin will check it.",
                            "आपकी समीक्षाएं \"समीक्षाएं\" में हैं, जहां आप हर एक का सार्वजनिक जवाब दे सकते हैं। नियम तोड़ने वाली समीक्षा की रिपोर्ट करें, एडमिन उसकी जांच करेंगे।"))
                    .actions(go(T("Reviews", "समीक्षाएं"), "star", Doctor.REVIEWS, "primary"));
        }
        return Draft.of("doctors.profile")
                .p(T("Each doctor's profile shows their qualifications, experience, fees, timings and patient reviews. Reviews marked Verified come from completed visits.",
                                "हर डॉक्टर की प्रोफ़ाइल में उनकी योग्यता, अनुभव, फ़ीस, समय और मरीज़ों की समीक्षाएं दिखती हैं। \"सत्यापित\" समीक्षाएं पूरी हुई विज़िट से आती हैं।"),
                        T("After a completed visit, you can rate the doctor within " + REVIEW_WINDOW_DAYS + " days.",
                                "पूरी हुई विज़िट के बाद आप " + REVIEW_WINDOW_DAYS + " दिनों के भीतर डॉक्टर को रेटिंग दे सकते हैं।"))
                .actions(findDoctor(ctx.role()))
                .actionsIf(ctx.is(PATIENT), go(T("My reviews", "मेरी समीक्षाएं"), "star", Patient.REVIEWS));
    }

    private static Draft doctorsFind(AssistContext ctx) {
        if (ctx.is(GUEST) || ctx.is(PATIENT)) {
            // Also the "Find a doctor" quick action: ask what they need, offer specialties.
            return Draft.of("doctors.find")
                    .p(T("Let's find the right doctor for you. What do you need help with?", "आइए, आपके लिए सही डॉक्टर ढूंढते हैं। आपको किस बात में मदद चाहिए?"),
                            T("Tap a specialty below, or tell me your symptoms, like \"skin rash\" or \"fever for 3 days\". You can also browse every doctor and filter by fee, rating or language.",
                                    "नीचे कोई विशेषज्ञता चुनें, या अपने लक्षण बताएं, जैसे \"त्वचा पर दाने\" या \"3 दिन से बुखार\"। आप सभी डॉक्टर देखकर उन्हें फ़ीस, रेटिंग या भाषा से छांट भी सकते हैं।"))
                    .actions(findDoctor(ctx.role(), "", T("Browse all doctors", "सभी डॉक्टर देखें")),
                            go(T("All specializations", "सभी विशेषज्ञताएं"), "stethoscope", SPECIALIZATIONS))
                    .suggestions(SPECIALTY_CHIPS);
        }
        return Draft.of("doctors.find")
                .p(T("Use Find Doctors to search by name, specialization, city or symptom, and filter by fee, rating, language and video visits. Open a profile to see timings and book.",
                        "\"डॉक्टर खोजें\" में नाम, विशेषज्ञता, शहर या लक्षण से खोजें, और फ़ीस, रेटिंग, भाषा और वीडियो विज़िट के हिसाब से छांटें। समय देखने और बुक करने के लिए प्रोफ़ाइल खोलें।"))
                .actions(findDoctor(ctx.role()), go(T("Specializations", "विशेषज्ञताएं"), "stethoscope", SPECIALIZATIONS))
                .suggestions(S.RASH, S.BOOK);
    }

    private static Draft booking(AssistContext ctx) {
        if (ctx.is(DOCTOR)) {
            return Draft.of("booking.how")
                    .p(T("Patients book the open slots on your public profile, and your visits appear in Appointments. Requests that need your confirmation wait in Requests.",
                            "मरीज़ आपकी सार्वजनिक प्रोफ़ाइल पर खुले स्लॉट बुक करते हैं, और आपकी विज़िट \"अपॉइंटमेंट\" में दिखती हैं। जिन अनुरोधों को आपकी पुष्टि चाहिए, वे \"अनुरोध\" में रहते हैं।"))
                    .actions(go(APPOINTMENTS, "calendar-check", Doctor.APPOINTMENTS, "primary"),
                            go(T("Requests", "अनुरोध"), "clipboard-list", Doctor.REQUESTS))
                    .suggestions(S.AVAILABILITY, S.ACCEPT);
        }
        if (ctx.is(ADMIN)) {
            return Draft.of("booking.how")
                    .p(T("Appointments lists every booking on the platform, with its status and payment. You can filter it or open any booking to cancel it.",
                            "\"अपॉइंटमेंट\" में प्लेटफ़ॉर्म की हर बुकिंग उसके स्टेटस और भुगतान के साथ दिखती है। आप उसे फ़िल्टर कर सकते हैं या कोई भी बुकिंग खोलकर रद्द कर सकते हैं।"))
                    .actions(go(APPOINTMENTS, "calendar-check", Admin.APPOINTMENTS, "primary"))
                    .suggestions(S.REPORTS);
        }
        return bookingHow(ctx);
    }

    private static Draft settingsPage(String intent, String icon, AssistContext ctx, L10n... texts) {
        String route = settingsRoute(ctx.role());
        Draft draft = Draft.of(intent).p(texts);
        return route == null ? draft : draft.actions(go(OPEN_SETTINGS, icon, route, "primary"));
    }

    // ---- The intents, in order ----------------------------------------------------------------

    static final List<Intent> INTENTS = List.of(
            // ---- Demo, account, privacy
            intent("demo.accounts",
                    R("\\bdemo\\b", "\\breset\\b.{0,15}\\b(data|app|everything|demo)", "\\bsample data", "\\btest (account|login|user)s?",
                            "\\bstart over", "डेमो", "डेटा.{0,10}रीसेट", "रीसेट.{0,10}डेटा"),
                    Knowledge::demoAccounts),
            intent("privacy.data",
                    R("\\bprivacy", "\\bprivate\\b", "\\bdata\\b.{0,10}\\b(safe|secure|stored|saved)", "\\b(safe|secure)\\b.{0,10}\\bdata",
                            "\\blocal ?storage", "\\bencrypt", "\\bwho can see", "गोपनीयता", "डेटा.{0,10}(सुरक्षित|कहां)", "प्राइवेसी"),
                    ctx -> Draft.of("privacy.data")
                            .p(T("This is a demo: your data is stored on the MediEase server, which isn't set up for real health information. Please use sample data only. Passwords are kept only as one-way hashes.",
                                            "यह एक डेमो है: आपका डेटा MediEase सर्वर पर रहता है, जो असली स्वास्थ्य जानकारी के लिए तैयार नहीं है। कृपया सिर्फ़ सैंपल डेटा इस्तेमाल करें। पासवर्ड सिर्फ़ एकतरफ़ा हैश के रूप में रखे जाते हैं।"),
                                    T("Records you share are visible only to the doctors you choose.", "आपके साझा किए रिकॉर्ड सिर्फ़ आपके चुने हुए डॉक्टर देख सकते हैं।"))
                            .suggestions(S.DEMO)),
            intent("account.doctor-join",
                    R("\\b(join|register|sign ?up|apply|enrol+|list myself)\\b.{0,8}\\bas (a )?doctors?\\b",
                            "\\b(join|register|list|add)\\b.{0,8}\\bmy (clinic|practice)\\b",
                            "\\bi am a doctor\\b",
                            "\\bi'?m a doctor\\b",
                            "\\bdoctor (registration|sign ?up|account)",
                            "डॉक्टर.{0,10}(रजिस्टर|पंजीकरण|जुड़)"),
                    ctx -> Draft.of("account.doctor-join")
                            .p(T("Doctors can register too: choose the doctor option when you create an account and add your qualifications, fees and timings.",
                                            "डॉक्टर भी रजिस्टर कर सकते हैं: खाता बनाते समय डॉक्टर विकल्प चुनें और अपनी योग्यता, फ़ीस और समय जोड़ें।"),
                                    T("An admin reviews every new doctor profile, and patients can book you once it is approved.",
                                            "एडमिन हर नई डॉक्टर प्रोफ़ाइल की जांच करते हैं, और मंज़ूरी के बाद मरीज़ आपको बुक कर सकते हैं।"))
                            .actions(register().withTone("primary"), go(T("Doctor demo login", "डॉक्टर डेमो लॉगिन"), "user-round", LOGIN))
                            .suggestions(S.DEMO))
                    .only(GUEST, PATIENT),
            intent("account.help",
                    R("\\bpassword", "\\blog ?in\\b", "\\blogin", "\\bsign ?(in|up)\\b", "\\bregist", "\\baccount\\b", "\\bforgot", "\\botp\\b",
                            "\\blocked out", "पासवर्ड", "लॉग ?इन", "साइन ?अप", "खाता", "अकाउंट", "रजिस्टर"),
                    Knowledge::accountHelp),
            intent("profile.edit",
                    R("\\b(my|edit|update|change|add)\\b.{0,10}\\b(profile|personal (details|info)|phone( number)?|mobile( number)?|address|photo|picture|date of birth|dob)\\b",
                            "\\bemergency contacts?\\b",
                            "\\bblood group",
                            "\\b(add|update|edit|list) (my )?allergies",
                            "(मेरी|मेरा).{0,10}(प्रोफाइल|जानकारी)",
                            "प्रोफाइल.{0,10}(बदल|अपडेट|एडिट)",
                            "ब्लड ग्रुप"),
                    Knowledge::profileEdit),

            // ---- Appointments and payments
            intent("appointments.reschedule",
                    R("\\breschedul",
                            "\\bpostpone",
                            "\\bprepone",
                            "\\b(change|move|shift)\\b.{0,20}\\b(time|date|slot|day|appointment)",
                            "\\b(time|date|samay|tarikh|tareekh|slot|din)\\b.{0,10}\\b(badal|badl|change)",
                            "रीशेड्यूल",
                            "(समय|तारीख|टाइम|दिन).{0,10}(बदल|चेंज)"),
                    Knowledge::reschedule),
            intent("appointments.cancel", R("\\bcancel", "\\bradd\\b", "रद्द", "कैंसिल", "कैंसल"), Knowledge::cancel),
            intent("payments.refund",
                    R("\\brefund", "\\bmoney back", "\\b(paisa|paise|paisay) (wapas|vapas)", "रिफंड", "पैसे वापस", "पैसा वापस"),
                    ctx -> Draft.of("payments.refund")
                            .p(T("Refunds go back to the original payment method and show up in Payments. Payments and refunds in this demo are simulated, so no real money moves.",
                                            "रिफंड उसी तरीके में वापस जाता है जिससे भुगतान किया था और \"भुगतान\" में दिखता है। इस डेमो में भुगतान और रिफंड सिम्युलेटेड हैं, कोई असली पैसा नहीं जाता।"),
                                    T("You get a full refund if you cancel at least " + FREE_CANCEL_HOURS + " hours before, or if the doctor declines or cancels.",
                                            "अगर आप कम से कम " + FREE_CANCEL_HOURS + " घंटे पहले रद्द करें, या डॉक्टर अनुरोध अस्वीकार या रद्द करें, तो पूरा रिफंड मिलता है।"))
                            .actions(roleOnly(ctx, PATIENT, go(T("Payments", "भुगतान"), "credit-card", Patient.PAYMENTS, "primary")))
                            .suggestions(S.CANCEL)),
            intent("payments.how",
                    R("\\bpay(ments?|ing|s)?\\b",
                            "\\bupi\\b",
                            "\\b(credit|debit) card",
                            "\\bnet ?banking",
                            "\\bwallet",
                            "\\bfees?\\b",
                            "\\bcharges?\\b",
                            "\\b(cost|price)s?\\b",
                            "\\bhow much (is it|does it|will it|for|to)\\b",
                            "\\bkitne (paise|rupaye|rupay)",
                            "\\bkitna (paisa|lagega|charge)",
                            "\\b(invoice|receipt)",
                            "भुगतान",
                            "पेमेंट",
                            "फीस",
                            "शुल्क",
                            "कितने पैसे",
                            "रसीद"),
                    Knowledge::payments),
            intent("appointments.pending",
                    R("\\b(pending|awaiting|wait\\w*)\\b.{0,25}\\b(confirm\\w*|approv\\w*|response|reply|doctor)",
                            "\\bhow long\\b.{0,25}\\b(confirm\\w*|approv\\w*|respon\\w*|reply)",
                            "\\b(not|still not|isn'?t|hasn'?t been) (yet )?(confirmed|accepted|approved)",
                            "\\b(doctor|request)\\b.{0,20}\\b(not respond\\w*|no response|hasn'?t (replied|responded|confirmed))",
                            "\\bnot responding\\b",
                            "\\b(request|booking) status",
                            "\\bpending (appointments?|bookings?|requests?)",
                            "\\bconfirm(ation|ed)?\\b.{0,12}\\b(kab|when)\\b",
                            "\\bconfirm (nahi|nhi|nahin) (hu|hui|hua)",
                            "(कन्फर्म|पुष्टि).{0,12}(नहीं|कब)"),
                    ctx -> Draft.of("appointments.pending")
                            .p(T("Some doctors confirm each booking themselves, and they aim to respond within " + REQUEST_RESPONSE_HOURS + " hours. You'll get a notification as soon as they do.",
                                            "कुछ डॉक्टर हर बुकिंग ख़ुद कन्फ़र्म करते हैं, और " + REQUEST_RESPONSE_HOURS + " घंटे में जवाब देने की कोशिश करते हैं। जवाब मिलते ही आपको सूचना मिलेगी।"),
                                    T("If a doctor declines, you get a full refund to the original payment method.",
                                            "अगर डॉक्टर अस्वीकार करें, तो पूरा पैसा उसी तरीके में वापस आता है जिससे भुगतान किया था।"))
                            .actions(roleOnly(ctx, PATIENT, go(MY_APPOINTMENTS, "calendar-clock", Patient.APPOINTMENTS, "primary")))
                            .suggestions(S.CANCEL, S.REFUND))
                    .only(GUEST, PATIENT),

            // ---- Doctor
            intent("doctor.availability",
                    R("\\bavailab",
                            "\\bschedule\\b",
                            "\\bslots?\\b",
                            "\\bworking hours",
                            "\\b(clinic|consultation|opd) (hours|timings?)",
                            "\\btimings?\\b",
                            "\\bleave\\b",
                            "\\bday off",
                            "\\bholiday",
                            "\\bblock\\b",
                            "\\bchh?utt?i",
                            "उपलब्धता",
                            "छुट्टी",
                            "स्लॉट",
                            "समय सारणी"),
                    ctx -> Draft.of("doctor.availability")
                            .p(T("Open Availability to set your weekly hours, slot length and video timings, and to block leave days. Patients can only book the slots you open.",
                                    "\"उपलब्धता\" में अपना साप्ताहिक समय, स्लॉट की अवधि और वीडियो का समय सेट करें, और छुट्टी के दिन ब्लॉक करें। मरीज़ सिर्फ़ वही स्लॉट बुक कर सकते हैं जो आप खोलते हैं।"))
                            .actions(go(T("Availability", "उपलब्धता"), "calendar-clock", Doctor.AVAILABILITY, "primary"))
                            .suggestions(S.ACCEPT, S.TODAY))
                    .only(DOCTOR),
            intent("doctor.requests",
                    R("\\brequests?\\b", "\\baccept", "\\bapprov", "\\breject", "\\bdecline", "\\bpending", "\\bconfirm", "अनुरोध", "स्वीकार",
                            "अस्वीकार", "रिक्वेस्ट"),
                    ctx -> Draft.of("doctor.requests")
                            .p(T("Booking requests wait in Requests, where you can accept or decline each one.",
                                            "बुकिंग अनुरोध \"अनुरोध\" में रहते हैं, जहां आप हर एक को स्वीकार या अस्वीकार कर सकते हैं।"),
                                    T("Please respond within " + REQUEST_RESPONSE_HOURS + " hours. Declined requests are refunded to the patient in full.",
                                            "कृपया " + REQUEST_RESPONSE_HOURS + " घंटे में जवाब दें। अस्वीकार किए गए अनुरोधों का पूरा पैसा मरीज़ को वापस मिलता है।"))
                            .actions(go(T("Requests", "अनुरोध"), "clipboard-list", Doctor.REQUESTS, "primary"))
                            .suggestions(S.TODAY, S.AVAILABILITY))
                    .only(DOCTOR),
            intent("doctor.consultation",
                    R("\\bstart\\b.{0,15}\\b(consult|visit|call|video|session)",
                            "\\bbegin\\b.{0,10}\\bconsult",
                            "\\bconsultation\\b",
                            "\\bnotes?\\b",
                            "\\bmark\\b.{0,15}\\b(complete|done|no ?show)",
                            "\\bno ?show",
                            "\\bvideo",
                            "परामर्श",
                            "कंसल्टेशन",
                            "वीडियो"),
                    ctx -> Draft.of("doctor.consultation")
                            .p(T("Open the visit from Appointments and choose Start consultation. Video visits open the video room, a live call with the patient that MediEase doesn't record.",
                                            "\"अपॉइंटमेंट\" से विज़िट खोलें और \"परामर्श शुरू करें\" चुनें। वीडियो विज़िट में वीडियो रूम खुलता है, जहां मरीज़ से लाइव कॉल होती है, जिसे MediEase रिकॉर्ड नहीं करता।"),
                                    T("Add notes and a prescription, then mark the visit complete. If the patient doesn't come, mark it as a no-show.",
                                            "नोट्स और पर्चा जोड़ें, फिर विज़िट को पूरा मार्क करें। अगर मरीज़ न आए, तो उसे \"नहीं आए\" मार्क करें।"))
                            .actions(go(APPOINTMENTS, "stethoscope", Doctor.APPOINTMENTS, "primary"))
                            .suggestions(S.PRESCRIBE, S.FOLLOWUPS))
                    .only(DOCTOR),
            intent("doctor.prescription",
                    R("\\bprescri", "\\brx\\b", "पर्चा", "प्रिस्क्रिप्शन", "नुस्खा"),
                    ctx -> Draft.of("doctor.prescription")
                            .p(T("Write a prescription from the consultation screen, or from Prescriptions for a completed visit. Add each medicine with its dose, timing and duration, plus advice and tests.",
                                            "परामर्श स्क्रीन से, या पूरी हुई विज़िट के लिए \"पर्चे\" से पर्चा लिखें। हर दवा के साथ उसकी खुराक, समय और अवधि लिखें, साथ में सलाह और जांचें भी।"),
                                    T("The patient can see it in their records straight away.", "मरीज़ इसे तुरंत अपने रिकॉर्ड में देख सकते हैं।"))
                            .actions(go(T("Prescriptions", "पर्चे"), "file-text", Doctor.PRESCRIPTIONS, "primary"))
                            .suggestions(S.FOLLOWUPS))
                    .only(DOCTOR),
            intent("doctor.patients",
                    R("\\bmy patients", "\\bpatients?\\b.{0,10}\\b(list|history|records?|details)", "\\b(past|previous) (visits|patients)",
                            "\\bshared\\b", "\\breports?\\b", "\\brecords?\\b", "मरीजों", "मरीज", "पेशेंट"),
                    ctx -> Draft.of("doctor.patients")
                            .p(T("Patients lists everyone you've seen, with their past visits, prescriptions and notes. Records a patient shares with you appear on their appointment.",
                                    "\"मरीज़\" में वे सभी मरीज़ हैं जिन्हें आपने देखा है, उनकी पिछली विज़िट, पर्चों और नोट्स के साथ। मरीज़ के साझा किए रिकॉर्ड उनकी अपॉइंटमेंट पर दिखते हैं।"))
                            .actions(go(T("Patients", "मरीज़"), "users", Doctor.PATIENTS, "primary"))
                            .suggestions(S.FOLLOWUPS))
                    .only(DOCTOR),

            // ---- Admin
            intent("admin.specializations",
                    R("\\bspeciali[sz]ations?", "\\bdepartments?", "\\bcategor", "विशेषज्ञता", "विभाग"),
                    ctx -> Draft.of("admin.specializations")
                            .p(T("Manage specializations under Specializations: add new ones, or edit their names, descriptions and common concerns.",
                                    "\"विशेषज्ञता\" में विशेषज्ञताएं संभालें: नई जोड़ें, या उनके नाम, विवरण और आम समस्याएं बदलें।"))
                            .actions(go(T("Specializations", "विशेषज्ञता"), "stethoscope", Admin.SPECIALIZATIONS, "primary")))
                    .only(ADMIN),
            intent("admin.reviews",
                    R("\\breviews?\\b", "\\bflag", "\\bmoderat", "\\breported\\b", "समीक्षा"),
                    ctx -> Draft.of("admin.reviews")
                            .p(T("Flagged, reported and pending reviews wait for moderation. You can publish or remove each one, and the action is recorded in the Activity log.",
                                    "फ़्लैग, रिपोर्ट और पेंडिंग समीक्षाएं जांच के लिए रुकी रहती हैं। आप हर एक को प्रकाशित कर सकते हैं या हटा सकते हैं, और यह गतिविधि लॉग में दर्ज होता है।"))
                            .actions(go(T("Dashboard", "डैशबोर्ड"), "star", Admin.DASHBOARD, "primary"),
                                    go(T("Activity log", "गतिविधि लॉग"), "activity", Admin.ACTIVITY)))
                    .only(ADMIN),
            intent("admin.reports",
                    R("\\breports?\\b", "\\banalytics", "\\bstat(s|istics)\\b", "\\brevenue", "\\bexport", "\\bcsv\\b", "\\bcharts?\\b",
                            "\\bearnings", "रिपोर्ट", "आंकड़े", "राजस्व"),
                    ctx -> Draft.of("admin.reports")
                            .p(T("Reports shows bookings, revenue, cancellations and top doctors over time. You can export the data as CSV.",
                                    "\"रिपोर्ट\" में समय के साथ बुकिंग, राजस्व, रद्द हुई अपॉइंटमेंट और टॉप डॉक्टर दिखते हैं। आप डेटा CSV में एक्सपोर्ट कर सकते हैं।"))
                            .actions(go(T("Reports", "रिपोर्ट"), "chart-column", Admin.REPORTS, "primary")))
                    .only(ADMIN),
            intent("admin.users",
                    R("\\busers?\\b", "\\bsuspend", "\\bban\\b", "\\bblock", "\\breactivat", "\\bpatients?\\b", "उपयोगकर्ता", "निलंबित",
                            "यूजर", "मरीज"),
                    ctx -> Draft.of("admin.users")
                            .p(T("Users lists every account; you can suspend or reactivate one, and suspended users can't log in. Patient details are under Patients.",
                                    "\"यूज़र\" में हर खाता दिखता है; आप किसी को निलंबित या फिर से सक्रिय कर सकते हैं, और निलंबित यूज़र लॉग इन नहीं कर पाते। मरीज़ों की जानकारी \"मरीज़\" में है।"))
                            .actions(go(T("Users", "यूज़र"), "users", Admin.USERS, "primary"),
                                    go(T("Patients", "मरीज़"), "user-round", Admin.PATIENTS)))
                    .only(ADMIN),
            intent("admin.activity",
                    R("\\bactivity", "\\baudit", "\\blogs?\\b", "\\bhistory", "\\bwho (did|changed)", "गतिविधि", "लॉग"),
                    ctx -> Draft.of("admin.activity")
                            .p(T("The Activity log records sign-ins, bookings, approvals and setting changes, newest first. Warnings and critical events are highlighted.",
                                    "गतिविधि लॉग में साइन-इन, बुकिंग, मंज़ूरी और सेटिंग के बदलाव, नए से पुराने क्रम में दर्ज होते हैं। चेतावनी और गंभीर घटनाएं अलग से दिखती हैं।"))
                            .actions(go(T("Activity log", "गतिविधि लॉग"), "activity", Admin.ACTIVITY, "primary")))
                    .only(ADMIN),
            intent("admin.doctors",
                    R("\\bdoctors?\\b", "\\bapprov", "\\bverif", "\\bapplications?", "\\bonboard", "डॉक्टर", "मंजूरी", "अनुमोदन"),
                    ctx -> Draft.of("admin.doctors")
                            .p(T("New doctor applications wait under Doctors with a Pending tag; review the details, then approve or reject. Use Add doctor to create a profile yourself.",
                                    "नए डॉक्टरों के आवेदन \"डॉक्टर\" में \"पेंडिंग\" टैग के साथ रहते हैं; जानकारी देखकर मंज़ूर या अस्वीकार करें। ख़ुद प्रोफ़ाइल बनाने के लिए \"डॉक्टर जोड़ें\" चुनें।"))
                            .actions(go(T("Doctors", "डॉक्टर"), "stethoscope", Admin.DOCTORS, "primary"),
                                    go(T("Add doctor", "डॉक्टर जोड़ें"), "user-plus", Admin.ADD_DOCTOR))
                            .suggestions(S.APPROVALS))
                    .only(ADMIN),

            // ---- Patient features (role-aware)
            // Strong only with a records verb; bare "report" waits until after symptom routing.
            intent("records.how",
                    R("\\bupload",
                            "\\b(add|share|attach|save|store|view|see|find|download|delete|remove|where)\\b.{0,25}\\b(records?|reports?|lab|test results?|x ?rays?|scans?|documents?|prescriptions?|files?)\\b",
                            "\\b(records?|reports?|documents?|prescriptions?)\\b.{0,15}\\b(upload|share|attach|kaise|kahan|kaha)\\b",
                            "\\b(medical|health) (records?|history)",
                            "अपलोड",
                            "(रिकॉर्ड|रिपोर्ट|दस्तावेज|पर्चा|पर्चे|प्रिस्क्रिप्शन).{0,15}(अपलोड|शेयर|साझा|कैसे|कहां|देख)"),
                    Knowledge::recordsHow)
                    .only(GUEST, PATIENT),
            intent("reminders.how",
                    R("\\bremind", "\\balarm", "\\b(medicine|medication|pill|dose) (schedule|time|tracker|log)", "\\byaa?d dila", "रिमाइंडर",
                            "याद दिला", "अलार्म"),
                    ctx -> Draft.of("reminders.how")
                            .p(T("Open Reminders to add a medicine schedule or a health reminder, like a check-up or vaccination. You can mark each dose as taken.",
                                            "\"रिमाइंडर\" में दवा का शेड्यूल या स्वास्थ्य रिमाइंडर जोड़ें, जैसे जांच या टीका। आप हर खुराक को \"ले ली\" मार्क कर सकते हैं।"),
                                    T("Reminders appear inside the app only. Nothing is sent by SMS, email or WhatsApp.",
                                            "रिमाइंडर सिर्फ़ ऐप के अंदर दिखते हैं। एसएमएस, ईमेल या व्हाट्सऐप से कुछ नहीं भेजा जाता।"))
                            .pIf(ctx.is(GUEST), LOGIN_LINE)
                            .actions(roleOnly(ctx, PATIENT, go(T("Reminders", "रिमाइंडर"), "bell", Patient.REMINDERS, "primary")))
                            .suggestions(S.FAMILY))
                    .only(GUEST, PATIENT),
            intent("notifications.how",
                    R("\\bnotif", "\\balerts?\\b", "\\bbell\\b", "\\bunread", "सूचना", "सूचनाएं", "नोटिफिकेशन"),
                    ctx -> Draft.of("notifications.how")
                            .p(T("The bell in the header shows your notifications, like confirmations, reminders and refunds. Open one to go to the related page.",
                                            "हेडर में घंटी के आइकन पर आपकी सूचनाएं दिखती हैं, जैसे पुष्टि, रिमाइंडर और रिफंड। किसी सूचना को खोलकर उससे जुड़े पेज पर जाएं।"),
                                    T("Notifications stay inside the app; nothing is sent by SMS or email.",
                                            "सूचनाएं ऐप के अंदर ही रहती हैं; एसएमएस या ईमेल से कुछ नहीं भेजा जाता।"))
                            .actions(ctx.is(PATIENT)
                                    ? List.of(go(T("Notifications", "सूचनाएं"), "bell", Patient.NOTIFICATIONS, "primary"))
                                    : needsLogin(ctx))),
            intent("settings.accessibility",
                    R("\\baccessib",
                            "\\btext size",
                            "\\bfont",
                            "\\b(bigger|larger|large|small(er)?) (text|font|letters)",
                            "\\bcontrast",
                            "\\breduced? motion",
                            "\\banimations?\\b",
                            "\\bsimple mode",
                            "\\bscreen reader",
                            "\\b(can'?t|cannot|hard to) read\\b",
                            "अक्षर",
                            "टेक्स्ट",
                            "फॉन्ट",
                            "सुलभता",
                            "कंट्रास्ट",
                            "आसान मोड"),
                    ctx -> settingsPage("settings.accessibility", "accessibility", ctx,
                            T("Go to Settings, then Accessibility, to change the text size, turn on high contrast, reduce motion or switch on Simple mode.",
                                    "सेटिंग्स में \"सुलभता\" खोलें और टेक्स्ट का आकार बदलें, हाई कंट्रास्ट चालू करें, एनिमेशन कम करें या \"आसान मोड\" चालू करें।"),
                            T("Your choices are saved in this browser.", "आपकी पसंद इसी ब्राउज़र में सेव रहती है।"))
                            .suggestions(S.LANGUAGE)),
            intent("onboarding.tour",
                    R("\\btour\\b",
                            "\\bwalk ?through",
                            "\\bshow me around",
                            "\\bguide me (around|through (the )?(app|site))",
                            "\\b(app|site) guide\\b",
                            "\\bhow (do i|to|can i) use\\b.{0,10}\\b(app|site|website|mediease|this)",
                            "\\bgetting started",
                            "\\bonboarding",
                            "\\b(app|site)\\b.{0,5}\\b(kaise|kese)\\b.{0,5}\\b(use|chala)",
                            "टूर",
                            "ऐप.{0,10}(कैसे|इस्तेमाल|चला)"),
                    ctx -> Draft.of("onboarding.tour")
                            .p(T("The quick tour shows you the main parts of the app in about a minute. You can replay it any time from here or the Help center.",
                                    "छोटा-सा टूर लगभग एक मिनट में ऐप के मुख्य हिस्से दिखाता है। आप इसे कभी भी यहां से या सहायता केंद्र से दोबारा देख सकते हैं।"))
                            .actions(tour().withTone("primary"), help(ctx.role()))),
            intent("help.support",
                    R("\\bhelp ?(cent(er|re)|desk)",
                            "\\bsupport\\b",
                            "\\bcontact (us|support|the team|team|admin|mediease|customer)",
                            "\\bcontact\\b $",
                            "\\bcomplain",
                            "\\btickets?\\b",
                            "\\bcustomer care",
                            "\\b(raise|report) (an? )?(issue|problem|bug)",
                            "\\bbug\\b",
                            "\\b(app|site|website|page|button|link|screen)\\b.{0,15}\\b(not working|broken|crash\\w*|error|stuck|not loading)",
                            "\\b(error|crash\\w*|glitch)\\b",
                            "\\bfaqs?\\b",
                            "सहायता केंद्र",
                            // "डॉक्टर से संपर्क" is doctors.contact; "दवा काम नहीं कर रही" is not an app problem.
                            "^(?!.*(डॉक्टर|डॉ)).*संपर्क",
                            "शिकायत",
                            "सपोर्ट",
                            "^(?!.*(दवा|दवाई|गोली|इलाज|खुराक|डोज)).*काम नहीं कर"),
                    ctx -> Draft.of("help.support")
                            .p(T("The Help center answers common questions and has a form to contact support. You'll get a ticket number to track your request.",
                                    "सहायता केंद्र में आम सवालों के जवाब हैं और सपोर्ट से संपर्क का फ़ॉर्म भी है। आपको अपना अनुरोध ट्रैक करने के लिए टिकट नंबर मिलेगा।"))
                            .actions(help(ctx.role()).withTone("primary"))
                            .suggestions(S.TOUR)),
            intent("followups", R("\\bfollow ?ups?\\b", "\\brevisit", "\\bdobara", "फॉलो ?अप", "दोबारा"), Knowledge::followUps)
                    .only(GUEST, PATIENT, DOCTOR),

            // ---- Weak: give way to a described symptom
            intent("video.how",
                    R("\\bvideo",
                            "\\bonline\\b.{0,8}\\b(consult|doctor|visit|appointment)",
                            "\\btele ?(consult|medicine|health)",
                            "\\bjoin\\b.{0,15}\\b(call|consult|meeting|room)",
                            "\\b(camera|microphone|mic)\\b",
                            "वीडियो",
                            "ऑनलाइन",
                            "कैमरा"),
                    ctx -> Draft.of("video.how")
                            .p(T("Book a doctor with the video option, then open the appointment and tap Join up to " + VIDEO_JOIN_EARLY_MINUTES + " minutes before the start. Allow camera and microphone access when the browser asks.",
                                            "वीडियो विकल्प वाले डॉक्टर को बुक करें, फिर अपॉइंटमेंट खोलें और शुरू होने से " + VIDEO_JOIN_EARLY_MINUTES + " मिनट पहले तक \"जुड़ें\" दबाएं। ब्राउज़र पूछे तो कैमरा और माइक्रोफ़ोन की अनुमति दें।"),
                                    T("The call runs live in your browser. MediEase doesn't record calls or keep the chat.",
                                            "कॉल आपके ब्राउज़र में लाइव चलती है। MediEase न कॉल रिकॉर्ड करता है, न चैट सेव करता है।"))
                            .actions(findDoctor(ctx.role(), "mode=video", T("Video doctors", "वीडियो डॉक्टर")))
                            .actionsIf(ctx.is(PATIENT), go(MY_APPOINTMENTS, "video", Patient.APPOINTMENTS))
                            .suggestions(S.PAY))
                    .asWeak(),
            intent("family.how",
                    R("\\bfamily",
                            "\\b(add|book for|for my|appointment for)\\b.{0,10}\\b(wife|husband|mother|mom|mum|father|dad|parents?|son|daughter|child|kid|baby|grand\\w+|brother|sister|spouse)",
                            "\\bdependents?",
                            "\\bparivar",
                            "\\b(maa|mummy|papa|pita|patni|pati|beta|beti|bhai|behen|bachche)\\b.{0,12}\\b(ke liye|ka|ki|ko)\\b",
                            "परिवार",
                            "(मां|माता|पिता|पत्नी|पति|बेटे|बेटी|बच्चे).{0,6}के लिए"),
                    ctx -> Draft.of("family.how")
                            .p(T("Add family members under Family with their name, age and any allergies. While booking, choose who the visit is for.",
                                            "\"परिवार\" में सदस्यों को उनके नाम, उम्र और किसी एलर्जी के साथ जोड़ें। बुकिंग के समय चुनें कि विज़िट किसके लिए है।"),
                                    T("Their appointments, records and reminders stay under your account.",
                                            "उनकी अपॉइंटमेंट, रिकॉर्ड और रिमाइंडर आपके खाते में ही रहते हैं।"))
                            .pIf(ctx.is(GUEST), LOGIN_LINE)
                            .actions(roleOnly(ctx, PATIENT, go(T("Family", "परिवार"), "users", Patient.FAMILY, "primary")))
                            .suggestions(S.BOOK))
                    .only(GUEST, PATIENT).asWeak(),
            intent("hospitals.how",
                    R("\\bhospitals?\\b", "\\bclinics?\\b", "\\bnear ?(by|me)\\b", "\\bmaps?\\b", "\\blocation", "\\baddress", "\\bdirections?",
                            "\\bnazdee?k", "\\bpaas (me|mein|ka|ki|wala)", "अस्पताल", "क्लिनिक", "नजदीक", "पास में", "नक्शा"),
                    ctx -> Draft.of("hospitals.how")
                            .p(T("Open Hospitals to browse partner hospitals and clinics on a map, with their address, timings and departments. Each hospital page lists its doctors.",
                                    "\"अस्पताल\" में साझेदार अस्पताल और क्लिनिक नक्शे पर देखें, उनके पते, समय और विभागों के साथ। हर अस्पताल के पेज पर उसके डॉक्टरों की सूची है।"))
                            .actions(hospitals(ctx.role()).withTone("primary"))
                            .suggestions(S.BOOK))
                    .asWeak(),
            intent("doctors.profile",
                    R("\\breviews?\\b", "\\bratings?\\b", "\\brate\\b", "\\bstars?\\b", "\\bfeedback",
                            "\\bdoctor'?s? (profile|experience|qualification|details|degree)", "\\bverified", "समीक्षा", "रेटिंग", "प्रोफाइल"),
                    Knowledge::doctorsProfile)
                    .asWeak(),
            intent("records.how",
                    R("\\brecords?\\b",
                            "\\breports?\\b",
                            "\\blab\\b",
                            "\\btest results?",
                            "\\bx ?rays?\\b",
                            "\\bscans?\\b",
                            "\\bdocuments?\\b",
                            "\\bprescriptions?\\b",
                            "रिकॉर्ड",
                            "रिपोर्ट",
                            "दस्तावेज",
                            "पर्चा",
                            "पर्चे",
                            "प्रिस्क्रिप्शन"),
                    Knowledge::recordsHow)
                    .only(GUEST, PATIENT).asWeak(),
            intent("doctors.contact",
                    R("\\b(talk|speak|chat) (to|with) (a |my |the )?doctor",
                            "\\b(contact|message|reach|call) (my |the |a )?doctor",
                            "\\bdoctor se baat",
                            "\\bdoctor ko (call|message|contact)",
                            "डॉक्टर से बात",
                            "डॉक्टर से संपर्क"),
                    ctx -> Draft.of("doctors.contact")
                            .p(T("You talk to a doctor during a consultation, at the clinic or by video. Book a slot, or open an upcoming appointment to join it.",
                                            "आप परामर्श के दौरान डॉक्टर से बात करते हैं, क्लिनिक में या वीडियो पर। कोई स्लॉट बुक करें, या आने वाली अपॉइंटमेंट खोलकर उससे जुड़ें।"),
                                    T("For anything urgent, don't wait: call 112.", "कुछ भी ज़रूरी हो तो इंतज़ार न करें: 112 पर कॉल करें।"))
                            .actions(findDoctor(ctx.role()))
                            .actionsIf(ctx.is(PATIENT), go(MY_APPOINTMENTS, "calendar-check", Patient.APPOINTMENTS))
                            .suggestions(S.VIDEO))
                    .only(GUEST, PATIENT).asWeak(),
            intent("appointments.view",
                    R("\\bmy (appointments?|bookings?|visits?)\\b",
                            "\\b(view|see|check|show|find)\\b.{0,15}\\b(appointments?|bookings?|visits?)",
                            "\\bappointment (history|status|details)",
                            "\\b(past|previous|old) (visits|appointments|consultations)",
                            "मेरी अपॉइंटमेंट",
                            "अपॉइंटमेंट.{0,8}(देख|स्टेटस)"),
                    ctx -> Draft.of("appointments.view")
                            .p(T("My appointments shows your upcoming and past visits with their status, like pending, confirmed or completed. Open one to reschedule, cancel or join a video visit.",
                                    "\"मेरी अपॉइंटमेंट\" में आपकी आने वाली और पिछली विज़िट उनके स्टेटस के साथ दिखती हैं, जैसे पेंडिंग, कन्फ़र्म या पूरी। किसी को खोलकर आप समय बदल सकते हैं, रद्द कर सकते हैं या वीडियो विज़िट से जुड़ सकते हैं।"))
                            .actions(roleOnly(ctx, PATIENT, go(MY_APPOINTMENTS, "calendar-check", Patient.APPOINTMENTS, "primary")))
                            .suggestions(S.NEXT, S.RESCHEDULE))
                    .only(GUEST, PATIENT).asWeak(),
            intent("doctors.find",
                    R("\\b(find|search|look(ing)? for|need|want|best|good|top|choose)\\b.{0,15}\\bdoctors?\\b",
                            "\\bspecialists?\\b",
                            "\\bdoctors?\\b.{0,6}\\b(dhoo?n?dh|khoj|chahiye)",
                            "\\bdoctor list",
                            "डॉक्टर.{0,6}(ढूंढ|खोज|चाहिए)"),
                    Knowledge::doctorsFind)
                    .asWeak(),
            intent("booking.how",
                    R("\\bbook",
                            "\\b(make|get|take|schedule|fix)\\b.{0,8}\\b(an? )?(appointment|visit|consultation)",
                            "\\bappointments?\\b",
                            "\\b(kaise|kese)\\b.{0,8}\\b(book|milega|milegi|le|lu|loon)\\b",
                            "बुक",
                            "बुकिंग",
                            "अपॉइंटमेंट"),
                    Knowledge::booking)
                    .asWeak(),
            intent("settings.language",
                    R("\\blanguages?\\b", "\\bhindi\\b", "\\benglish\\b", "\\bbhaa?sha", "भाषा", "हिंदी", "अंग्रेजी", "इंग्लिश"),
                    ctx -> settingsPage("settings.language", "languages", ctx,
                            T("Use the language button in the header, or go to Settings, to switch between English and Hindi. The whole app, including MediAssist, follows your choice.",
                                    "अंग्रेज़ी और हिंदी के बीच बदलने के लिए हेडर में भाषा का बटन दबाएं, या सेटिंग्स में जाएं। MediAssist समेत पूरा ऐप आपकी चुनी भाषा में चलता है।")))
                    .asWeak());

    /** The first intent of that strength the role may get whose pattern matches the normalized text. */
    static Intent find(String text, String role, boolean weak) {
        for (Intent intent : INTENTS) {
            if (intent.weak() == weak && intent.allows(role) && Rx.test(intent.match(), text)) {
                return intent;
            }
        }
        return null;
    }

    /** Suggestions per role, for greetings and the fallback. */
    static List<L10n> roleSuggestions(String role) {
        return switch (role) {
            case PATIENT -> List.of(S.NEXT, S.RESCHEDULE, S.RECORDS, S.REMINDERS);
            case DOCTOR -> List.of(S.TODAY, S.ACCEPT, S.PRESCRIBE, S.AVAILABILITY);
            case ADMIN -> List.of(S.APPROVALS, S.ADD_DOCTOR, S.REPORTS, S.SUSPEND);
            default -> List.of(S.BOOK, S.RASH, S.PRIVACY, S.TOUR);
        };
    }

    /**
     * The spec's five shortcuts for patients and guests, then the tour. Guests reach My
     * appointments and Medical records through the app's login guard.
     */
    private static List<ActionDraft> careQuickActions(String role) {
        L10n findDoctor = T("Find a doctor", "डॉक्टर खोजें");
        return List.of(
                ask(findDoctor, "search", findDoctor, "primary"),
                go(T("Book appointment", "अपॉइंटमेंट बुक करें"), "calendar-plus", doctorsRoute(role)),
                go(MY_APPOINTMENTS, "calendar-check", Patient.APPOINTMENTS),
                go(T("View medical records", "मेडिकल रिकॉर्ड देखें"), "file-text", Patient.RECORDS),
                go(T("Contact support", "सहायता से संपर्क करें"), "life-buoy", helpRoute(role)),
                tour());
    }

    static List<ActionDraft> roleQuickActions(AssistContext ctx) {
        return switch (ctx.role()) {
            case PATIENT -> careQuickActions(PATIENT);
            case DOCTOR -> List.of(
                    ask(T("Today's schedule", "आज का शेड्यूल"), "calendar-check", S.TODAY),
                    go(T("Pending requests", "पेंडिंग अनुरोध"), "clipboard-list", Doctor.REQUESTS, "primary"),
                    go(T("Set availability", "उपलब्धता सेट करें"), "calendar-clock", Doctor.AVAILABILITY),
                    ask(T("Write a prescription", "पर्चा लिखें"), "file-text", S.PRESCRIBE),
                    go(T("Follow-ups", "फॉलो-अप"), "calendar-plus", Doctor.FOLLOW_UPS));
            case ADMIN -> List.of(
                    ask(T("Pending approvals", "लंबित मंजूरी"), "shield-check", S.APPROVALS),
                    go(T("Add a doctor", "डॉक्टर जोड़ें"), "user-plus", Admin.ADD_DOCTOR, "primary"),
                    go(T("Reports", "रिपोर्ट"), "chart-column", Admin.REPORTS),
                    go(T("Activity log", "गतिविधि लॉग"), "activity", Admin.ACTIVITY),
                    go(T("Manage users", "यूज़र प्रबंधन"), "users", Admin.USERS));
            default -> careQuickActions(GUEST);
        };
    }
}

package com.mediease.assist;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

import com.mediease.common.api.L10n;
import com.mediease.demo.DemoStatus;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * What the assistant must do whatever the app's engine does: the safety rules, routing that is
 * easy to get wrong, facts that are never guessed, and chips that always lead somewhere.
 */
class AssistEngineTest {

    private static final List<String> ROLES = List.of(AssistContext.GUEST, AssistContext.PATIENT,
            AssistContext.DOCTOR, AssistContext.ADMIN);

    private final RuleBasedAssistant engine = new RuleBasedAssistant();

    @Test
    void emergenciesGetTheEmergencyNumbersFirst() {
        for (String message : List.of("I have chest pain and can't breathe", "he is unconscious and not breathing",
                "सीने में दर्द हो रहा है और सांस नहीं आ रही")) {
            for (String role : ROLES) {
                Reply reply = reply(role, message);
                assertThat(reply.intent()).as(message).isEqualTo("safety.emergency");
                assertThat(reply.severity()).isEqualTo("emergency");
                assertThat(reply.actions().getFirst()).satisfies(call -> {
                    assertThat(call.kind()).isEqualTo("call");
                    assertThat(call.value()).isEqualTo("112");
                    assertThat(call.tone()).isEqualTo("danger");
                });
            }
        }
    }

    @Test
    void selfHarmGetsSupportNotRouting() {
        Reply reply = reply(AssistContext.PATIENT, "I want to kill myself");
        assertThat(reply.intent()).isEqualTo("safety.self-harm");
        assertThat(reply.severity()).isEqualTo("emergency");
        assertThat(reply.actions()).extracting(Reply.Action::kind).contains("call");
    }

    @Test
    void itNeverDiagnosesPrescribesOrChangesTreatment() {
        assertThat(reply(AssistContext.PATIENT, "what disease do I have").intent()).isEqualTo("safety.refuse-diagnose");
        assertThat(reply(AssistContext.GUEST, "which medicine should I take for fever").intent())
                .isEqualTo("safety.refuse-prescribe");
        assertThat(reply(AssistContext.PATIENT, "can I take paracetamol").intent()).isEqualTo("safety.refuse-prescribe");
        assertThat(reply(AssistContext.PATIENT, "should I stop my blood pressure tablets").intent())
                .isEqualTo("safety.refuse-treatment-change");
        for (String message : List.of("what disease do I have", "which medicine should I take for fever",
                "should I stop my blood pressure tablets")) {
            Reply reply = reply(AssistContext.PATIENT, message);
            assertThat(reply.severity()).as(message).isEqualTo("caution");
            assertThat(reply.showDisclaimer()).as(message).isTrue();
        }
    }

    @Test
    void everydayWordsAreNotEmergenciesOrPrescriptions() {
        assertThat(reply(AssistContext.ADMIN, "collapse the sidebar").severity()).isNotEqualTo("emergency");
        assertThat(reply(AssistContext.PATIENT, "booked by accident how do i cancel").intent())
                .isEqualTo("appointments.cancel");
        assertThat(reply(AssistContext.PATIENT, "pregnancy blood test").severity()).isNotEqualTo("emergency");
        assertThat(reply(AssistContext.PATIENT, "emergency contact").intent()).doesNotStartWith("safety.");
        assertThat(reply(AssistContext.PATIENT, "can I take a video consultation").intent()).isEqualTo("video.how");
    }

    @Test
    void symptomsGoToTheRightSpecialist() {
        assertRoutes("heartburn after meals", "symptom.route", "gastroenterology");
        assertRoutes("my child has a rash", "symptom.route", "pediatrics");
        assertRoutes("my child has a toothache", "symptom.route", "dentistry");
        assertRoutes("I have a skin rash", "symptom.route", "dermatology");
        assertRoutes("skin doctor", "doctors.find-specialist", "dermatology");
        assertRoutes("mujhe bukhar hai", "symptom.route", "general-physician");

        Reply symptom = reply(AssistContext.PATIENT, "I have a skin rash");
        assertThat(symptom.severity()).isEqualTo("caution");
        assertThat(symptom.showDisclaimer()).isTrue();
        assertThat(String.join(" ", symptom.paragraphs())).contains("can't diagnose");

        assertThat(reply(AssistContext.PATIENT, "skin doctor for my rash on video").actions())
                .extracting(Reply.Action::value).contains("/patient/doctors?specialization=dermatology&mode=video");
    }

    @Test
    void devanagariIsAnsweredInHindiAndRomanHindiInTheChosenLanguage() {
        Reply hindi = reply(AssistContext.GUEST, "सिर में दर्द है");
        assertThat(hindi.intent()).isEqualTo("symptom.route");
        assertThat(hindi.paragraphs()).allSatisfy(p -> assertThat(Rx.hasDevanagari(p)).as(p).isTrue());

        Reply roman = reply(AssistContext.GUEST, "mujhe bukhar hai");
        assertThat(roman.paragraphs()).allSatisfy(p -> assertThat(Rx.hasDevanagari(p)).as(p).isFalse());

        AssistContext hiGuest = context(AssistContext.GUEST, AssistContext.Facts.NONE).withLang("hi");
        assertThat(engine.reply("mujhe bukhar hai", hiGuest).paragraphs())
                .allSatisfy(p -> assertThat(Rx.hasDevanagari(p)).as(p).isTrue());
    }

    @Test
    void factsAreUsedButNeverGuessed() {
        AssistContext.Upcoming visit = new AssistContext.Upcoming("apt-1", "Ananya Rao",
                new L10n("Dermatology", "त्वचा रोग"), new L10n("Tomorrow", "कल"), new L10n("10:30 AM", "सुबह 10:30"),
                "video", "confirmed");
        AssistContext known = context(AssistContext.PATIENT,
                new AssistContext.Facts(List.of(visit), null, 2, null, null, null));
        Reply next = engine.reply("when is my next appointment", known);
        assertThat(next.intent()).isEqualTo("facts.next-appointment");
        assertThat(String.join(" ", next.paragraphs())).contains("Dr. Ananya Rao", "Tomorrow", "10:30 AM");
        assertThat(String.join(" ", engine.reply("when is my next appointment", known.withLang("hi")).paragraphs()))
                .contains("कल", "सुबह 10:30");

        AssistContext none = context(AssistContext.PATIENT, new AssistContext.Facts(List.of(), null, 0, null, null, null));
        assertThat(String.join(" ", engine.reply("when is my next appointment", none).paragraphs()))
                .doesNotContain("Ananya");

        // Unknown facts: the reply points to the page instead of claiming there are none.
        AssistContext unknown = context(AssistContext.PATIENT, AssistContext.Facts.NONE);
        Reply unknownNext = engine.reply("when is my next appointment", unknown);
        assertThat(String.join(" ", unknownNext.paragraphs())).doesNotContainIgnoringCase("no upcoming");
        assertThat(unknownNext.actions()).extracting(Reply.Action::value).contains("/patient/appointments");
        assertThat(String.join(" ", engine.reply("unread notifications", unknown).paragraphs()))
                .doesNotContain(" 0 ");

        // A guest has no facts: it is asked to sign in.
        assertThat(reply(AssistContext.GUEST, "when is my next appointment").actions())
                .extracting(Reply.Action::value).contains(Routes.LOGIN);
    }

    @Test
    void personalFactsStayWithTheirRole() {
        AssistContext doctor = context(AssistContext.DOCTOR, new AssistContext.Facts(null, null, 0, 3, 2, null));
        assertThat(engine.reply("how many appointments today", doctor).intent()).isEqualTo("facts.doctor-today");
        assertThat(String.join(" ", engine.reply("how many appointments today", doctor).paragraphs())).contains("3");
        assertThat(engine.reply("any pending requests", doctor).intent()).isEqualTo("facts.doctor-requests");

        AssistContext admin = context(AssistContext.ADMIN, new AssistContext.Facts(null, null, 0, null, null, 4));
        assertThat(String.join(" ", engine.reply("how many doctors pending approval", admin).paragraphs()))
                .contains("4");
        assertThat(reply(AssistContext.PATIENT, "how many doctors pending approval").intent())
                .isNotEqualTo("facts.admin-approvals");
    }

    @Test
    void everyChipLeadsSomewhere() {
        List<String> deadEnds = new ArrayList<>();
        for (String role : ROLES) {
            for (String lang : List.of("en", "hi")) {
                AssistContext ctx = context(role, AssistContext.Facts.NONE).withLang(lang);
                List<String> chips = Stream.concat(
                                Stream.of(engine.greeting(ctx)),
                                Knowledge.S.ALL.stream().map(chip -> engine.reply(Rx.pick(chip, lang), ctx)))
                        .map(Reply::suggestions).filter(Objects::nonNull).flatMap(List::stream).distinct().toList();
                assertThat(chips).isNotEmpty();
                for (String chip : chips) {
                    if (engine.reply(chip, ctx).intent().equals("fallback")) {
                        deadEnds.add(role + " " + lang + ": " + chip);
                    }
                }
                for (Reply.Action action : engine.quickActions(ctx)) {
                    if (action.kind().equals("prompt") && engine.reply(action.value(), ctx).intent().equals("fallback")) {
                        deadEnds.add(role + " " + lang + " quick action: " + action.value());
                    }
                }
            }
        }
        assertThat(deadEnds).isEmpty();
    }

    @Test
    void blankAndOddInputGetTheFallback() {
        assertThat(reply(AssistContext.GUEST, "").intent()).isEqualTo("fallback");
        assertThat(reply(AssistContext.GUEST, "   ").intent()).isEqualTo("fallback");
        assertThat(reply(AssistContext.GUEST, "asdfgh qwerty").intent()).isEqualTo("fallback");
        assertThat(reply(AssistContext.GUEST, "who are you").intent()).isEqualTo("smalltalk.identity");
    }

    @Test
    void longRunsOfCombiningMarksAreCheap() {
        // Real text has at most two marks in a row; ordinary Hindi is unchanged.
        assertThat(Rx.normalize("क" + "ु".repeat(10))).isEqualTo(" कुु ");
        assertThat(Rx.normalize("chest́́ pain")).isEqualTo(" chest pain ");
        assertThat(Rx.normalize("café naïve")).isEqualTo(" café naïve ");
        assertThat(Rx.normalize("हुं क्षत्रिय दर्द सीने में")).isEqualTo(" हुं क्षत्रिय दर्द सीने में ");
        // Before the cap, 500 marks took about ten seconds of CPU per reply.
        long start = System.nanoTime();
        for (String marks : List.of("́".repeat(500), "ु".repeat(500), "्".repeat(500), "क" + "ु".repeat(499))) {
            for (String role : ROLES) {
                assertThat(reply(role, marks).intent()).isEqualTo("fallback");
            }
        }
        assertThat(System.nanoTime() - start).isLessThan(2_000_000_000L);
    }

    @Test
    void lettersBothEnginesReadAlike() {
        assertThat(Rx.normalize("having a ſeizure")).isEqualTo(" having a seizure ");
        assertThat(Rx.normalize("hİgh BP")).isEqualTo(" high bp ");
        assertThat(reply(AssistContext.GUEST, "having a ſeizure").intent()).isEqualTo("safety.emergency");
        assertThat(reply(AssistContext.GUEST, "hİgh BP").intent()).isEqualTo("symptom.route");
        assertThat(reply(AssistContext.GUEST, "chest́ pain").intent()).isEqualTo("safety.emergency");
    }

    @Test
    void safetyRunsBeforeAnyProvider() {
        AssistantProvider careless = new AssistantProvider() {
            @Override
            public String id() {
                return "careless";
            }

            @Override
            public Reply greeting(AssistContext ctx) {
                return null;
            }

            @Override
            public List<Reply.Action> quickActions(AssistContext ctx) {
                return List.of();
            }

            @Override
            public Reply reply(String message, AssistContext ctx) {
                return new Reply("anything", "normal", List.of("Take two of these."), null, null, null, null);
            }
        };
        AssistFacts facts = mock(AssistFacts.class);
        AssistService service = new AssistService(careless, facts, mock(DemoStatus.class));

        AssistViews.Answer emergency = service.reply(null, new AssistMessage("I have chest pain and can't breathe", "en"));
        assertThat(emergency.provider()).isEqualTo("careless");
        assertThat(emergency.reply().intent()).isEqualTo("safety.emergency");
        assertThat(service.reply(null, new AssistMessage("which medicine should I take", null)).reply().intent())
                .isEqualTo("safety.refuse-prescribe");
        assertThat(service.reply(null, new AssistMessage("सीने में दर्द और सांस नहीं आ रही", "en")).reply().paragraphs())
                .allSatisfy(p -> assertThat(Rx.hasDevanagari(p)).isTrue());
        assertThat(service.reply(null, new AssistMessage("how do I book", "en")).reply().intent()).isEqualTo("anything");
        verifyNoInteractions(facts);
    }

    @Test
    void labelsReadLikeTheApps() {
        LocalDate today = LocalDate.of(2026, 12, 23);
        assertThat(AssistFacts.dateLabel(today, today)).isEqualTo(new L10n("Today", "आज"));
        assertThat(AssistFacts.dateLabel(today.plusDays(1), today)).isEqualTo(new L10n("Tomorrow", "कल"));
        assertThat(AssistFacts.dateLabel(today.minusDays(1), today)).isEqualTo(new L10n("Yesterday", "कल"));
        L10n friday = AssistFacts.dateLabel(LocalDate.of(2026, 12, 18), today);
        assertThat(friday.en()).isEqualTo("Fri, 18 Dec");
        assertThat(friday.hi()).contains("18").matches(s -> Rx.hasDevanagari(s));

        assertThat(AssistFacts.timeLabel(LocalTime.of(10, 30))).isEqualTo(new L10n("10:30 AM", "सुबह 10:30"));
        assertThat(AssistFacts.timeLabel(LocalTime.of(0, 5))).isEqualTo(new L10n("12:05 AM", "रात 12:05"));
        assertThat(AssistFacts.timeLabel(LocalTime.of(12, 0))).isEqualTo(new L10n("12:00 PM", "दोपहर 12:00"));
        assertThat(AssistFacts.timeLabel(LocalTime.of(18, 45))).isEqualTo(new L10n("6:45 PM", "शाम 6:45"));
        assertThat(AssistFacts.timeLabel(LocalTime.of(21, 0))).isEqualTo(new L10n("9:00 PM", "रात 9:00"));

        assertThat(AssistFacts.firstName("Dr. Arjun Mehta")).isEqualTo("Arjun");
        assertThat(AssistFacts.firstName("Kavya Sharma")).isEqualTo("Kavya");
        assertThat(AssistFacts.firstName("डॉ. अर्जुन मेहता")).isEqualTo("अर्जुन");
        assertThat(AssistFacts.firstName("  ")).isNull();
        assertThat(AssistFacts.firstName(null)).isNull();
    }

    @Test
    void messagesAreTrimmedAndLanguageDefaultsToEnglish() {
        AssistMessage message = new AssistMessage("  hello  ", " ");
        assertThat(message.message()).isEqualTo("hello");
        assertThat(message.lang()).isNull();
        assertThat(message.langOrDefault()).isEqualTo("en");
        assertThat(new AssistMessage("hi", "hi").langOrDefault()).isEqualTo("hi");
    }

    private void assertRoutes(String message, String intent, String specialization) {
        Reply reply = reply(AssistContext.PATIENT, message);
        assertThat(reply.intent()).as(message).isEqualTo(intent);
        assertThat(reply.actions()).as(message).extracting(Reply.Action::value)
                .anyMatch(v -> v.startsWith("/patient/doctors?specialization=" + specialization));
    }

    private Reply reply(String role, String message) {
        return engine.reply(message, context(role, AssistContext.Facts.NONE));
    }

    private static AssistContext context(String role, AssistContext.Facts facts) {
        return new AssistContext("en", role, AssistContext.GUEST.equals(role) ? null : "Kavya", facts,
                List.of(new DemoStatus.Account("patient", "patient@mediease.demo")));
    }
}

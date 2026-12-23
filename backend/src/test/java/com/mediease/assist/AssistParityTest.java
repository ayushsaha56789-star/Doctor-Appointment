package com.mediease.assist;

import static org.assertj.core.api.Assertions.assertThat;

import com.mediease.common.api.L10n;
import com.mediease.demo.DemoStatus;
import java.io.IOException;
import java.io.InputStream;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/**
 * The server's MediAssist gives the app's replies. {@code assist/parity.json} holds the app
 * engine's replies to every chip and a corpus of messages, in both languages, for guests and for
 * each role with and without facts; {@code scripts/assist-parity.mjs} writes it from the app's
 * TypeScript. Intents the server words for itself are compared on intent and severity only.
 */
class AssistParityTest {

    private static final List<DemoStatus.Account> DEMO_ACCOUNTS = List.of(
            new DemoStatus.Account("patient", "patient@mediease.demo"),
            new DemoStatus.Account("doctor", "doctor@mediease.demo"),
            new DemoStatus.Account("admin", "admin@mediease.demo"));

    private static Map<String, Object> fixture;
    private static List<AssistContext> contexts;
    private static List<String> messages;
    private static List<Object> replies;
    private static List<String> reworded;

    private final RuleBasedAssistant engine = new RuleBasedAssistant();

    @BeforeAll
    @SuppressWarnings("unchecked")
    static void load() throws IOException {
        try (InputStream in = AssistParityTest.class.getResourceAsStream("/assist/parity.json")) {
            assertThat(in).as("assist/parity.json; run node scripts/assist-parity.mjs").isNotNull();
            fixture = JsonMapper.builder().build().readValue(in, Map.class);
        }
        contexts = ((List<Map<String, Object>>) fixture.get("contexts")).stream()
                .map(AssistParityTest::context).toList();
        messages = (List<String>) fixture.get("messages");
        replies = (List<Object>) fixture.get("replies");
        reworded = (List<String>) fixture.get("reworded");
    }

    @Test
    void theProviderIsTheAppsEngine() {
        assertThat(engine.id()).isEqualTo(fixture.get("provider"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void greetingsAndQuickActionsMatchTheApp() {
        List<String> mismatches = new ArrayList<>();
        List<Map<String, Object>> greetings = (List<Map<String, Object>>) fixture.get("greetings");
        for (Map<String, Object> g : greetings) {
            AssistContext ctx = contexts.get(((Number) g.get("context")).intValue()).withLang((String) g.get("lang"));
            compare("greeting " + describe(g.get("context"), ctx), plain(engine.greeting(ctx)),
                    replies.get(((Number) g.get("greeting")).intValue()), mismatches);
            compare("quick actions " + describe(g.get("context"), ctx), plain(engine.quickActions(ctx)),
                    replies.get(((Number) g.get("quickActions")).intValue()), mismatches);
        }
        assertThat(greetings).hasSize(contexts.size() * 2);
        assertThat(mismatches).as(summary(mismatches)).isEmpty();
    }

    @Test
    @SuppressWarnings("unchecked")
    void repliesMatchTheApp() {
        List<String> mismatches = new ArrayList<>();
        List<List<Object>> cases = (List<List<Object>>) fixture.get("cases");
        for (List<Object> c : cases) {
            int context = ((Number) c.get(0)).intValue();
            AssistContext ctx = contexts.get(context).withLang((String) c.get(1));
            String message = messages.get(((Number) c.get(2)).intValue());
            Object expected = replies.get(((Number) c.get(3)).intValue());
            Object actual = plain(engine.reply(message, ctx));
            if (actual instanceof Map<?, ?> reply && reworded.contains(reply.get("intent"))) {
                actual = Map.of("intent", reply.get("intent"), "severity", reply.get("severity"));
            }
            compare(describe(context, ctx) + " \"" + message + "\"", actual, expected, mismatches);
        }
        assertThat(cases).hasSize(contexts.size() * 2 * messages.size());
        assertThat(mismatches).as(summary(mismatches)).isEmpty();
    }

    // --- Fixture to engine types.

    @SuppressWarnings("unchecked")
    private static AssistContext context(Map<String, Object> c) {
        Map<String, Object> f = (Map<String, Object>) c.get("facts");
        AssistContext.Facts facts = AssistContext.Facts.NONE;
        if (f != null) {
            List<Map<String, Object>> visits = (List<Map<String, Object>>) f.get("upcomingAppointments");
            Map<String, Object> dose = (Map<String, Object>) f.get("nextDose");
            facts = new AssistContext.Facts(
                    visits == null ? null : visits.stream().map(v -> new AssistContext.Upcoming(
                            (String) v.get("id"), (String) v.get("doctorName"), both(v.get("specialization")),
                            both(v.get("dateLabel")), both(v.get("timeLabel")), (String) v.get("mode"),
                            (String) v.get("status"))).toList(),
                    dose == null ? null : new AssistContext.NextDose((String) dose.get("medicine"),
                            both(dose.get("timeLabel"))),
                    integer(f.get("unreadNotifications")), integer(f.get("todaysAppointments")),
                    integer(f.get("pendingRequests")), integer(f.get("pendingDoctorApprovals")));
        }
        return new AssistContext("en", (String) c.get("role"), (String) c.get("userName"), facts, DEMO_ACCOUNTS);
    }

    /** The fixture's labels are plain strings; the server's are in both languages. */
    private static L10n both(Object label) {
        return new L10n((String) label, (String) label);
    }

    private static Integer integer(Object n) {
        return n == null ? null : ((Number) n).intValue();
    }

    // --- Engine types to JSON-like values, as the API writes them (nulls left out).

    private static Object plain(Object value) {
        if (value instanceof Reply r) {
            Map<String, Object> m = new LinkedHashMap<>();
            put(m, "intent", r.intent());
            put(m, "severity", r.severity());
            put(m, "paragraphs", r.paragraphs());
            put(m, "bullets", r.bullets());
            put(m, "actions", r.actions());
            put(m, "suggestions", r.suggestions());
            put(m, "showDisclaimer", r.showDisclaimer());
            return m;
        }
        if (value instanceof Reply.Action a) {
            Map<String, Object> m = new LinkedHashMap<>();
            put(m, "label", a.label());
            put(m, "icon", a.icon());
            put(m, "kind", a.kind());
            put(m, "value", a.value());
            put(m, "tone", a.tone());
            return m;
        }
        if (value instanceof List<?> list) {
            return list.stream().map(AssistParityTest::plain).toList();
        }
        if (value instanceof Map<?, ?> map) {
            Map<String, Object> m = new LinkedHashMap<>();
            map.forEach((k, v) -> put(m, (String) k, v));
            return m;
        }
        if (value instanceof String s) {
            return Normalizer.normalize(s, Normalizer.Form.NFC);
        }
        return value;
    }

    private static void put(Map<String, Object> m, String key, Object value) {
        if (value != null) {
            m.put(key, plain(value));
        }
    }

    private static void compare(String what, Object actual, Object expected, List<String> mismatches) {
        Object want = plain(expected);
        if (!want.equals(actual)) {
            mismatches.add(what + "\n      app:    " + want + "\n      server: " + actual);
        }
    }

    private static String describe(Object index, AssistContext ctx) {
        return "[context " + index + " " + ctx.role() + " " + ctx.lang() + "]";
    }

    private static String summary(List<String> mismatches) {
        return mismatches.size() + " mismatches; first ones:\n  "
                + String.join("\n  ", mismatches.subList(0, Math.min(12, mismatches.size())));
    }
}

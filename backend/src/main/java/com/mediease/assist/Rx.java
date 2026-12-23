package com.mediease.assist;

import com.mediease.common.api.L10n;
import java.text.Normalizer;
import java.util.Arrays;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Text helpers of the rule-based assistant, the same as the app's {@code engine/text.ts}: messages
 * are normalized before matching, and patterns are compiled the same way, so both engines agree.
 *
 * <p>Java's {@code \b} and {@code \w} are ASCII-only, as they are in JavaScript, so the patterns
 * are copied from the app unchanged. Hindi parts never use {@code \b}.
 */
final class Rx {

    private static final Pattern APOSTROPHES = Pattern.compile("[’‘`´]");
    private static final Pattern PUNCTUATION = Pattern.compile("[^\\p{L}\\p{M}\\p{N}'\\s]");
    private static final Pattern REPEATS = Pattern.compile("([a-z])\\1{2,}");
    private static final Pattern SPACES = Pattern.compile("\\s+");
    /** Combining marks left on a plain letter after NFC, such as the dot "İ" keeps in lower case. */
    private static final Pattern LATIN_MARKS = Pattern.compile("([a-z])\\p{M}+");
    /** Three or more combining marks in a row; real text has at most two. */
    private static final Pattern MARK_RUNS = Pattern.compile("(\\p{M}{2})\\p{M}+");
    private static final Pattern DEVANAGARI = Pattern.compile("[\\u0900-\\u097F]");
    private static final int FLAGS = Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE;

    private Rx() {
    }

    /** A string in both UI languages. */
    static L10n T(String en, String hi) {
        return new L10n(en, hi);
    }

    /** The text in the language. */
    static String pick(L10n text, String lang) {
        return "hi".equals(lang) ? text.hi() : text.en();
    }

    /**
     * Folds Devanagari spelling variants: drops the nukta (ज़ → ज) and treats chandrabindu as
     * anusvara (आँख → आंख). Applied to both input and patterns.
     */
    static String foldHindi(String s) {
        return s.replace("़", "").replace('ँ', 'ं');
    }

    /**
     * Lower-cases, folds Hindi variants, unifies apostrophes, strips punctuation and squeezes
     * letters repeated 3+ times ("hiii" → "hi"). The result is padded with single spaces so
     * patterns can anchor on " word ".
     *
     * <p>Combining marks are where the engines' word boundaries differ: JavaScript ends a word
     * at a mark, Java counts the mark as part of the word, and at each {@code \b} next to one it
     * walks back over the whole run of marks, so a long run made one reply take seconds. So marks
     * still left on a plain letter after NFC are dropped ("chest́ pain", or the dot "İ" keeps in
     * lower case), other runs are cut to two (real text has at most two), and the long s is
     * folded (ſ → s), which JavaScript matches as "s". The app does the same.
     */
    static String normalize(String input) {
        String s = Normalizer.normalize(input, Normalizer.Form.NFC).toLowerCase(Locale.ROOT).replace('ſ', 's');
        s = LATIN_MARKS.matcher(foldHindi(s)).replaceAll("$1");
        s = MARK_RUNS.matcher(s).replaceAll("$1");
        s = APOSTROPHES.matcher(s).replaceAll("'");
        s = PUNCTUATION.matcher(s).replaceAll(" ");
        s = REPEATS.matcher(s).replaceAll("$1");
        s = SPACES.matcher(s).replaceAll(" ").strip();
        return " " + s + " ";
    }

    static boolean hasDevanagari(String s) {
        return DEVANAGARI.matcher(s).find();
    }

    /**
     * Compiles pattern sources into one case-insensitive pattern. Hindi parts are folded the same
     * way as the input (after NFC, so a precomposed nukta letter folds too).
     */
    static Pattern R(String... parts) {
        return Pattern.compile(Arrays.stream(parts)
                .map(part -> foldHindi(Normalizer.normalize(part, Normalizer.Form.NFC)))
                .collect(Collectors.joining("|")), FLAGS);
    }

    /** A plain pattern, compiled with the same flags but not folded. */
    static Pattern plain(String source) {
        return Pattern.compile(source, FLAGS);
    }

    /** Whether the pattern matches anywhere in the text, as JavaScript's {@code test} does. */
    static boolean test(Pattern pattern, String text) {
        return pattern.matcher(text).find();
    }

    /** The length of the longest trimmed match, or 0 when there is none. */
    static int longestMatch(Pattern pattern, String text) {
        Matcher m = pattern.matcher(text);
        int best = 0;
        while (m.find()) {
            best = Math.max(best, m.group().strip().length());
        }
        return best;
    }

    /** A title the name may already carry: "Dr. ", "Dr ", "Doctor ", "डॉ. ". Not "Drew". */
    private static final Pattern DR_TITLE = plain("^\\s*(?:dr\\.|dr\\s|doctor\\s|डॉ\\.?)\\s*");

    /** "Ananya" or "Dr. Ananya" → "Dr. Ananya" (Hindi "डॉ. Ananya"). */
    static String drName(String name, String lang) {
        return ("hi".equals(lang) ? "डॉ." : "Dr.") + " " + DR_TITLE.matcher(name).replaceFirst("").strip();
    }

    static String drName(String name) {
        return drName(name, "en");
    }

    /** English count with a noun: "1 request", "3 requests". */
    static String count(int n, String one, String many) {
        return n + " " + (n == 1 ? one : many);
    }
}

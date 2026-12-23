package com.mediease.review;

import com.mediease.common.error.ApiException;
import com.mediease.common.text.TextInputs;
import com.mediease.policy.Policies;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/** The app's review rules ({@code review.service.ts} and the review form) that the server applies too. */
final class ReviewRules {

    /** The tags the review form offers, in its order. */
    static final List<String> TAGS = List.of("Explains clearly", "On time", "Friendly", "Patient listener", "Thorough",
            "Good follow-up", "Clean clinic", "Value for money");

    /** Reviews take up to 30 days after the visit; the app shows the same window. */
    static final int WINDOW_DAYS = Policies.REVIEW_WINDOW_DAYS;

    private static final Pattern EMAIL = Pattern.compile("[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+");
    private static final Pattern LINK = Pattern.compile(
            "(?i)\\b(?:https?://|www\\.)\\S+|\\b[a-z0-9-]{2,}\\.(?:com|net|org|io|co\\.in)\\b");
    /** Ten or more digits, with or without spaces, dashes or a leading +. */
    private static final Pattern PHONE = Pattern.compile("(?:\\+?\\d[\\s-]?){10,}");

    private ReviewRules() {
    }

    /**
     * Whether the text gives a phone number, an email address or a link. Such a review is held for
     * an admin to check ("flagged") instead of being published, as the app's moderation expects.
     */
    static boolean hasContactDetails(String... texts) {
        for (String text : texts) {
            if (text != null && (EMAIL.matcher(text).find() || LINK.matcher(text).find() || PHONE.matcher(text).find())) {
                return true;
            }
        }
        return false;
    }

    /** "Rohan Mehta" becomes "Rohan M.", the name a review is shown under. */
    static String shortName(String name) {
        String[] parts = name == null ? new String[0] : name.trim().split("\\s+");
        if (parts.length == 0 || parts[0].isEmpty()) {
            return "Patient";
        }
        String shortened = parts.length > 1
                ? parts[0] + " " + parts[parts.length - 1].substring(0, parts[parts.length - 1].offsetByCodePoints(0, 1)) + "."
                : parts[0];
        return TextInputs.clip(shortened, 40);
    }

    /** At most {@code max} characters, ending with "…" when cut, for notification text. */
    static String truncate(String text, int max) {
        if (text.codePointCount(0, text.length()) <= max) {
            return text;
        }
        return text.substring(0, text.offsetByCodePoints(0, max - 1)).trim() + "…";
    }

    /** The tags as the form writes them; a tag the form does not offer is refused. */
    static List<String> tags(List<String> given) {
        return tags(given, List.of());
    }

    /**
     * The tags as the form writes them, for an edit: a tag already on the review stays allowed
     * even when the form no longer offers it (older reviews carry "Good listener"), so sending
     * the review back unchanged works. Any other tag the form does not offer is refused.
     */
    static List<String> tags(List<String> given, List<String> kept) {
        List<String> out = new ArrayList<>();
        for (String tag : given) {
            String known = TAGS.stream().filter(t -> t.equalsIgnoreCase(tag)).findFirst()
                    .or(() -> kept.stream().filter(t -> t.equalsIgnoreCase(tag)).findFirst())
                    .orElseThrow(() -> ApiException.invalidFields(Map.of("tags", "Choose tags from the list.")));
            if (!out.contains(known)) {
                out.add(known);
            }
        }
        return List.copyOf(out);
    }
}

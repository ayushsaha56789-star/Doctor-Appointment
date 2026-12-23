package com.mediease.admin;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * The {@code where} clause of an admin list, built from the filters that were given. Values are
 * always bound as parameters; only the fixed SQL fragments the callers pass are written in.
 */
final class Where {

    private final List<String> conditions = new ArrayList<>();
    private final Map<String, Object> params = new LinkedHashMap<>();

    /** Adds {@code condition} with one parameter, unless the value is null or blank. */
    Where and(String condition, String param, Object value) {
        if (value == null || value instanceof String text && text.isBlank()) {
            return this;
        }
        conditions.add(condition);
        params.put(param, value);
        return this;
    }

    /** Adds a condition with no parameter. */
    Where and(String condition) {
        conditions.add(condition);
        return this;
    }

    /**
     * The search box: every word must appear somewhere in {@code haystack}, an SQL text expression
     * (lower-cased here), as the app's search does.
     */
    Where search(String haystack, String q) {
        if (q == null) {
            return this;
        }
        int n = 0;
        for (String word : q.trim().toLowerCase(Locale.ROOT).split("\\s+")) {
            if (word.isEmpty()) {
                continue;
            }
            String param = "q" + n++;
            conditions.add("lower(" + haystack + ") like :" + param + " escape '\\'");
            params.put(param, "%" + word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
            if (n == 8) {
                break;
            }
        }
        return this;
    }

    /** A copy to which more conditions can be added, for counts that ignore one filter. */
    Where copy() {
        Where copy = new Where();
        copy.conditions.addAll(conditions);
        copy.params.putAll(params);
        return copy;
    }

    String sql() {
        return conditions.isEmpty() ? "true" : String.join(" and ", conditions);
    }

    Map<String, Object> params() {
        return params;
    }
}

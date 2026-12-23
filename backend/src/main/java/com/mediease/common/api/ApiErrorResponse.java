package com.mediease.common.api;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.util.Map;

/**
 * Body of every error response:
 * <pre>{ "error": { "code", "message": { "en", "hi" }, "fields" }, "path", "timestamp", "requestId" }</pre>
 * {@code code} is a stable kebab-case value (for example {@code slot-taken}), the same codes the
 * prototype's {@code ApiError} uses. {@code fields} maps a request field to a plain-English message
 * and is left out when empty. {@code requestId} matches the {@code X-Request-Id} response header and
 * the server log. Successful responses are plain JSON, not wrapped.
 */
public record ApiErrorResponse(ErrorBody error, String path, Instant timestamp, String requestId) {

    public static ApiErrorResponse of(String code, L10n message, Map<String, String> fields, String path, String requestId) {
        return new ApiErrorResponse(new ErrorBody(code, message, fields), path, Instant.now(), requestId);
    }

    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    public record ErrorBody(String code, L10n message, Map<String, String> fields) {}
}

package com.mediease.common.error;

import com.mediease.common.api.L10n;
import java.util.Map;

/**
 * An expected failure. {@link GlobalExceptionHandler} turns it into an {@code ApiErrorResponse}
 * with the code's HTTP status, and the code's default message unless a more specific one is given.
 */
public class ApiException extends RuntimeException {

    private final ErrorCode errorCode;
    private final L10n localizedMessage;
    private final Map<String, String> fields;

    public ApiException(ErrorCode errorCode) {
        this(errorCode, null, Map.of());
    }

    public ApiException(ErrorCode errorCode, L10n message) {
        this(errorCode, message, Map.of());
    }

    public ApiException(ErrorCode errorCode, L10n message, Map<String, String> fields) {
        super(errorCode.code() + ": " + (message == null ? errorCode.message() : message).en());
        this.errorCode = errorCode;
        this.localizedMessage = message == null ? errorCode.message() : message;
        this.fields = fields == null ? Map.of() : Map.copyOf(fields);
    }

    public ErrorCode errorCode() {
        return errorCode;
    }

    /** The message to show, in English and Hindi. */
    public L10n localized() {
        return localizedMessage;
    }

    /** Per-field messages (plain English), for {@link ErrorCode#VALIDATION_FAILED}. */
    public Map<String, String> fields() {
        return fields;
    }

    public static ApiException notFound(String en, String hi) {
        return new ApiException(ErrorCode.NOT_FOUND, new L10n(en, hi));
    }

    /** 400 with per-field messages, in the same shape as Bean Validation failures. */
    public static ApiException invalidFields(Map<String, String> fields) {
        return new ApiException(ErrorCode.VALIDATION_FAILED, null, fields);
    }
}

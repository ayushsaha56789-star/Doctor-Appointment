package com.mediease.common.error;

import com.mediease.common.api.ApiErrorResponse;
import com.mediease.common.api.L10n;
import com.mediease.common.web.RequestIdFilter;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.http.ResponseEntity;

/** Builds the error envelope, for the exception handler and for the security filters. */
public final class ErrorResponses {

    private ErrorResponses() {
    }

    public static ApiErrorResponse body(ErrorCode code, L10n message, Map<String, String> fields, HttpServletRequest request) {
        return ApiErrorResponse.of(code.code(), message == null ? code.message() : message,
                fields == null ? Map.of() : fields, request.getRequestURI(), RequestIdFilter.currentId());
    }

    public static ResponseEntity<ApiErrorResponse> entity(ErrorCode code, L10n message, Map<String, String> fields,
                                                          HttpServletRequest request) {
        return ResponseEntity.status(code.status()).body(body(code, message, fields, request));
    }
}

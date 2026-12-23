package com.mediease.common.error;

import com.mediease.common.api.ApiErrorResponse;
import com.mediease.common.api.L10n;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import java.sql.SQLException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.validation.FieldError;
import org.springframework.web.ErrorResponse;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/**
 * Maps every exception raised by a controller to the error envelope ({@link ApiErrorResponse}).
 * Unexpected errors are logged with the request id and never leak internal details.
 */
@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    /**
     * Database constraints that two requests can hit by racing past the service checks. Each maps to
     * the code the service would have returned, so clients see one error either way.
     */
    private static final List<KnownConstraint> KNOWN_CONSTRAINTS = List.of(
            new KnownConstraint("ex_appointments_doctor_slot", ErrorCode.SLOT_TAKEN),
            new KnownConstraint("ux_users_email", ErrorCode.EMAIL_TAKEN),
            new KnownConstraint("reviews_appointment_id_key", ErrorCode.ALREADY_REVIEWED));

    /** PostgreSQL's SQLSTATE for an exclusion-constraint violation. Only appointments use one. */
    private static final String EXCLUSION_VIOLATION = "23P01";

    /** PostgreSQL's SQLSTATE class for data exceptions, such as a number out of range. */
    private static final String DATA_EXCEPTION_CLASS = "22";

    private record KnownConstraint(String name, ErrorCode code) {
    }

    @ExceptionHandler(ApiException.class)
    ResponseEntity<ApiErrorResponse> handleApi(ApiException ex, HttpServletRequest request) {
        return ErrorResponses.entity(ex.errorCode(), ex.localized(), ex.fields(), request);
    }

    @ExceptionHandler(RateLimitedException.class)
    ResponseEntity<ApiErrorResponse> handleRateLimited(RateLimitedException ex, HttpServletRequest request) {
        return ResponseEntity.status(ex.errorCode().status())
                .header(HttpHeaders.RETRY_AFTER, Long.toString(ex.retryAfterSeconds()))
                .body(ErrorResponses.body(ex.errorCode(), ex.localized(), ex.fields(), request));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<ApiErrorResponse> handleBodyValidation(MethodArgumentNotValidException ex, HttpServletRequest request) {
        Map<String, String> fields = new LinkedHashMap<>();
        for (FieldError error : ex.getBindingResult().getFieldErrors()) {
            fields.putIfAbsent(error.getField(), error.getDefaultMessage());
        }
        ex.getBindingResult().getGlobalErrors()
                .forEach(error -> fields.putIfAbsent(error.getObjectName(), error.getDefaultMessage()));
        return validationFailed(fields, request);
    }

    @ExceptionHandler(HandlerMethodValidationException.class)
    ResponseEntity<ApiErrorResponse> handleParameterValidation(HandlerMethodValidationException ex, HttpServletRequest request) {
        Map<String, String> fields = new LinkedHashMap<>();
        ex.getParameterValidationResults().forEach(result -> {
            String name = result.getMethodParameter().getParameterName();
            result.getResolvableErrors().forEach(error -> fields.putIfAbsent(name, error.getDefaultMessage()));
        });
        return validationFailed(fields, request);
    }

    @ExceptionHandler(ConstraintViolationException.class)
    ResponseEntity<ApiErrorResponse> handleConstraintViolation(ConstraintViolationException ex, HttpServletRequest request) {
        Map<String, String> fields = new LinkedHashMap<>();
        ex.getConstraintViolations().forEach(violation -> {
            String path = violation.getPropertyPath().toString();
            String name = path.contains(".") ? path.substring(path.lastIndexOf('.') + 1) : path;
            fields.putIfAbsent(name, violation.getMessage());
        });
        return validationFailed(fields, request);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<ApiErrorResponse> handleUnreadable(HttpMessageNotReadableException ex, HttpServletRequest request) {
        return ErrorResponses.entity(ErrorCode.MALFORMED_REQUEST, null, Map.of(), request);
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    ResponseEntity<ApiErrorResponse> handleTypeMismatch(MethodArgumentTypeMismatchException ex, HttpServletRequest request) {
        return validationFailed(Map.of(ex.getName(), "Invalid value."), request);
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    ResponseEntity<ApiErrorResponse> handleMissingParameter(MissingServletRequestParameterException ex, HttpServletRequest request) {
        return validationFailed(Map.of(ex.getParameterName(), "This parameter is required."), request);
    }

    @ExceptionHandler(NoResourceFoundException.class)
    ResponseEntity<ApiErrorResponse> handleNoResource(NoResourceFoundException ex, HttpServletRequest request) {
        return ErrorResponses.entity(ErrorCode.NOT_FOUND,
                L10n.of("Nothing was found at this address.", "इस पते पर कुछ नहीं मिला।"), Map.of(), request);
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    ResponseEntity<ApiErrorResponse> handleMethod(HttpRequestMethodNotSupportedException ex, HttpServletRequest request) {
        return ErrorResponses.entity(ErrorCode.METHOD_NOT_ALLOWED, null, Map.of(), request);
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    ResponseEntity<ApiErrorResponse> handleMediaType(HttpMediaTypeNotSupportedException ex, HttpServletRequest request) {
        return ErrorResponses.entity(ErrorCode.UNSUPPORTED_MEDIA_TYPE, null, Map.of(), request);
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<ApiErrorResponse> handleUploadSize(MaxUploadSizeExceededException ex, HttpServletRequest request) {
        return ErrorResponses.entity(ErrorCode.TOO_LARGE, null, Map.of(), request);
    }

    @ExceptionHandler(AccessDeniedException.class)
    ResponseEntity<ApiErrorResponse> handleAccessDenied(AccessDeniedException ex, HttpServletRequest request) {
        return ErrorResponses.entity(ErrorCode.FORBIDDEN, null, Map.of(), request);
    }

    @ExceptionHandler(ObjectOptimisticLockingFailureException.class)
    ResponseEntity<ApiErrorResponse> handleOptimisticLock(ObjectOptimisticLockingFailureException ex, HttpServletRequest request) {
        return ErrorResponses.entity(ErrorCode.CONFLICT, null, Map.of(), request);
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    ResponseEntity<ApiErrorResponse> handleDataIntegrity(DataIntegrityViolationException ex, HttpServletRequest request) {
        String state = sqlState(ex);
        // Spring reports PostgreSQL's data errors (class 22: a value out of range, a negative
        // OFFSET) as integrity violations too. Those are a value the code should have refused, not
        // a race with another request, so they must not read "changed in the meantime".
        if (state != null && state.startsWith(DATA_EXCEPTION_CLASS)) {
            log.error("Database rejected a value on {} {} (SQLSTATE {})", request.getMethod(), request.getRequestURI(),
                    state, ex);
            return ErrorResponses.entity(ErrorCode.INTERNAL, null, Map.of(), request);
        }
        String detail = String.valueOf(ex.getMostSpecificCause().getMessage());
        log.warn("Data integrity violation on {}: {}", request.getRequestURI(), detail);
        for (KnownConstraint known : KNOWN_CONSTRAINTS) {
            if (detail.contains("\"" + known.name() + "\"")) {
                return ErrorResponses.entity(known.code(), null, Map.of(), request);
            }
        }
        if (EXCLUSION_VIOLATION.equals(state)) {
            return ErrorResponses.entity(ErrorCode.SLOT_TAKEN, null, Map.of(), request);
        }
        return ErrorResponses.entity(ErrorCode.CONFLICT, null, Map.of(), request);
    }

    /**
     * Two transactions that each waited for the other: PostgreSQL ends one of them (40P01). Two
     * bookings of one slot can do this while checking the appointments' exclusion constraint, and
     * then the other booking wins, so the loser hears that the slot was taken. Other lock failures
     * (a serialization failure, a lock timeout) are a conflict the client may retry.
     */
    @ExceptionHandler(PessimisticLockingFailureException.class)
    ResponseEntity<ApiErrorResponse> handleLockFailure(PessimisticLockingFailureException ex, HttpServletRequest request) {
        String detail = String.valueOf(ex.getMostSpecificCause().getMessage());
        log.warn("Lock failure on {} {} (SQLSTATE {}): {}", request.getMethod(), request.getRequestURI(), sqlState(ex),
                detail.replace('\n', ' '));
        if (detail.contains("exclusion constraint") && detail.contains("\"appointments\"")) {
            return ErrorResponses.entity(ErrorCode.SLOT_TAKEN, null, Map.of(), request);
        }
        return ErrorResponses.entity(ErrorCode.CONFLICT, null, Map.of(), request);
    }

    /**
     * The client went away while its response was being written, typically a closed tab ending a
     * live notification stream. Nothing can be sent, so nothing is, and it is not an error.
     */
    @ExceptionHandler(AsyncRequestNotUsableException.class)
    ResponseEntity<ApiErrorResponse> handleClientGone(AsyncRequestNotUsableException ex, HttpServletRequest request) {
        log.debug("Client went away on {} {}: {}", request.getMethod(), request.getRequestURI(), ex.getMessage());
        return null;
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<ApiErrorResponse> handleUnexpected(Exception ex, HttpServletRequest request) {
        // Other Spring MVC exceptions carry their own status (for example 406 or 413).
        if (ex instanceof ErrorResponse response && response.getStatusCode().is4xxClientError()) {
            return ErrorResponses.entity(forClientStatus(response.getStatusCode().value()), null, Map.of(), request);
        }
        log.error("Unexpected error on {} {}", request.getMethod(), request.getRequestURI(), ex);
        return ErrorResponses.entity(ErrorCode.INTERNAL, null, Map.of(), request);
    }

    private static ErrorCode forClientStatus(int status) {
        return switch (status) {
            case 401 -> ErrorCode.UNAUTHENTICATED;
            case 403 -> ErrorCode.FORBIDDEN;
            case 404 -> ErrorCode.NOT_FOUND;
            case 405 -> ErrorCode.METHOD_NOT_ALLOWED;
            case 409 -> ErrorCode.CONFLICT;
            case 413 -> ErrorCode.TOO_LARGE;
            case 415 -> ErrorCode.UNSUPPORTED_MEDIA_TYPE;
            case 429 -> ErrorCode.RATE_LIMITED;
            default -> ErrorCode.MALFORMED_REQUEST;
        };
    }

    /** The SQLSTATE of the first {@link SQLException} in the cause chain, if any. */
    private static String sqlState(Throwable ex) {
        for (Throwable t = ex; t != null; t = t.getCause() == t ? null : t.getCause()) {
            if (t instanceof SQLException sql && sql.getSQLState() != null) {
                return sql.getSQLState();
            }
        }
        return null;
    }

    private static ResponseEntity<ApiErrorResponse> validationFailed(Map<String, String> fields, HttpServletRequest request) {
        return ErrorResponses.entity(ErrorCode.VALIDATION_FAILED, null, fields, request);
    }
}

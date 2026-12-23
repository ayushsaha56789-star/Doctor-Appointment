package com.mediease.common.error;

import com.mediease.common.api.L10n;
import com.mediease.policy.Policies;
import org.springframework.http.HttpStatus;

/**
 * Every error the API returns: a stable kebab-case code, its HTTP status and a default message in
 * English and Hindi. The first group uses the same codes and wording as the Angular prototype's
 * {@code ApiError}, so the frontend shows the same text whether the error comes from the browser
 * or from the server. A thrower can replace the message with a more specific one.
 */
public enum ErrorCode {

    // ---- Codes the prototype already uses ------------------------------------------------------

    INVALID_CREDENTIALS("invalid-credentials", HttpStatus.UNAUTHORIZED,
            "That email and password don’t match. Check them and try again.",
            "ईमेल और पासवर्ड मेल नहीं खाते। जाँचकर फिर कोशिश करें।"),
    SUSPENDED("suspended", HttpStatus.FORBIDDEN,
            "This account is suspended. Contact support for help.",
            "यह खाता निलंबित है। मदद के लिए सहायता से संपर्क करें।"),
    EMAIL_TAKEN("email-taken", HttpStatus.CONFLICT,
            "An account with this email already exists. Try logging in.",
            "इस ईमेल से खाता पहले से है। लॉग इन करके देखें।"),
    NO_ACCOUNT("no-account", HttpStatus.NOT_FOUND,
            "No account uses this email.",
            "इस ईमेल से कोई खाता नहीं है।"),
    SIGNED_OUT("signed-out", HttpStatus.UNAUTHORIZED,
            "Please log in again.",
            "कृपया फिर से लॉग इन करें।"),
    WRONG_PASSWORD("wrong-password", HttpStatus.BAD_REQUEST,
            "Your current password is not correct.",
            "आपका मौजूदा पासवर्ड सही नहीं है।"),
    DOCTOR_UNAVAILABLE("doctor-unavailable", HttpStatus.CONFLICT,
            "This doctor is not taking bookings right now.",
            "ये डॉक्टर अभी बुकिंग नहीं ले रहे हैं।"),
    MODE_UNAVAILABLE("mode-unavailable", HttpStatus.BAD_REQUEST,
            "This doctor does not offer that consultation type.",
            "ये डॉक्टर यह परामर्श प्रकार नहीं देते।"),
    TOO_FAR("too-far", HttpStatus.BAD_REQUEST,
            "You can book up to " + Policies.BOOKING_WINDOW_DAYS + " days ahead.",
            "आप " + Policies.BOOKING_WINDOW_DAYS + " दिन आगे तक बुक कर सकते हैं।"),
    SLOT_TAKEN("slot-taken", HttpStatus.CONFLICT,
            "Sorry, someone just booked that time. Please pick another slot.",
            "माफ़ करें, यह समय अभी किसी और ने बुक कर लिया। कृपया दूसरा स्लॉट चुनें।"),
    PAYMENT_FAILED("payment-failed", HttpStatus.PAYMENT_REQUIRED,
            "The simulated payment did not go through. Nothing was charged; try again or pick another method.",
            "सिम्युलेटेड भुगतान नहीं हो पाया। कोई पैसा नहीं कटा; फिर कोशिश करें या दूसरा तरीका चुनें।"),
    RESCHEDULE_BLOCKED("reschedule-blocked", HttpStatus.CONFLICT,
            "This appointment can’t be rescheduled.",
            "यह अपॉइंटमेंट बदला नहीं जा सकता।"),
    NOT_ACTIVE("not-active", HttpStatus.CONFLICT,
            "This appointment is no longer active.",
            "यह अपॉइंटमेंट अब सक्रिय नहीं है।"),
    NOT_FOUND("not-found", HttpStatus.NOT_FOUND,
            "We couldn’t find what you were looking for.",
            "आप जो ढूँढ रहे थे, वह नहीं मिला।"),
    TOO_LARGE("too-large", HttpStatus.CONTENT_TOO_LARGE,
            "Files must be 10 MB or smaller.",
            "फ़ाइल 10 MB या उससे छोटी होनी चाहिए।"),
    BAD_TYPE("bad-type", HttpStatus.UNSUPPORTED_MEDIA_TYPE,
            "Upload a PDF, PNG, JPG or WebP file.",
            "PDF, PNG, JPG या WebP फ़ाइल अपलोड करें।"),
    STORAGE_FULL("storage-full", HttpStatus.INSUFFICIENT_STORAGE,
            "Your storage is full. Remove some files and try again.",
            "आपका स्टोरेज भर गया है। कुछ फ़ाइलें हटाकर फिर कोशिश करें।"),
    ALREADY_REVIEWED("already-reviewed", HttpStatus.CONFLICT,
            "You have already reviewed this visit.",
            "आप इस विज़िट की समीक्षा पहले ही कर चुके हैं।"),
    SELF("self", HttpStatus.CONFLICT,
            "You can’t suspend your own account.",
            "आप अपना खाता निलंबित नहीं कर सकते।"),

    // ---- Codes only the server returns ---------------------------------------------------------

    VALIDATION_FAILED("validation-failed", HttpStatus.BAD_REQUEST,
            "Some details need fixing. Check the highlighted fields.",
            "कुछ जानकारी ठीक करनी होगी। चिह्नित फ़ील्ड जाँचें।"),
    MALFORMED_REQUEST("malformed-request", HttpStatus.BAD_REQUEST,
            "The request could not be read. Please try again.",
            "अनुरोध पढ़ा नहीं जा सका। कृपया फिर कोशिश करें।"),
    RESET_LINK_INVALID("reset-link-invalid", HttpStatus.BAD_REQUEST,
            "This reset link has expired or was already used. Ask for a new one.",
            "यह रीसेट लिंक पुराना हो गया है या पहले ही इस्तेमाल हो चुका है। नया लिंक मँगवाएँ।"),
    KEY_REUSED("key-reused", HttpStatus.UNPROCESSABLE_CONTENT,
            "This booking was already sent with other details. Please start the booking again.",
            "यह बुकिंग पहले दूसरी जानकारी के साथ भेजी जा चुकी है। कृपया बुकिंग फिर से शुरू करें।"),
    UNAUTHENTICATED("unauthenticated", HttpStatus.UNAUTHORIZED,
            "Please log in to continue.",
            "जारी रखने के लिए लॉग इन करें।"),
    TOKEN_INVALID("token-invalid", HttpStatus.UNAUTHORIZED,
            "Your session has expired. Please log in again.",
            "आपका सत्र समाप्त हो गया है। कृपया फिर से लॉग इन करें।"),
    FORBIDDEN("forbidden", HttpStatus.FORBIDDEN,
            "You don’t have permission to do this.",
            "आपको यह करने की अनुमति नहीं है।"),
    METHOD_NOT_ALLOWED("method-not-allowed", HttpStatus.METHOD_NOT_ALLOWED,
            "This action is not supported here.",
            "यहाँ यह कार्रवाई उपलब्ध नहीं है।"),
    UNSUPPORTED_MEDIA_TYPE("unsupported-media-type", HttpStatus.UNSUPPORTED_MEDIA_TYPE,
            "Send the request body as JSON.",
            "अनुरोध का डेटा JSON के रूप में भेजें।"),
    CONFLICT("conflict", HttpStatus.CONFLICT,
            "This was changed in the meantime. Refresh and try again.",
            "इस बीच इसमें बदलाव हुआ है। पेज रीफ़्रेश करके फिर कोशिश करें।"),
    RATE_LIMITED("rate-limited", HttpStatus.TOO_MANY_REQUESTS,
            "Too many attempts. Please wait a minute and try again.",
            "बहुत ज़्यादा कोशिशें हुईं। एक मिनट रुककर फिर कोशिश करें।"),
    INTERNAL("internal", HttpStatus.INTERNAL_SERVER_ERROR,
            "Something went wrong on our side. Please try again.",
            "हमारी तरफ़ से कुछ गड़बड़ हुई। कृपया फिर कोशिश करें।");

    private final String code;
    private final HttpStatus status;
    private final L10n message;

    ErrorCode(String code, HttpStatus status, String en, String hi) {
        this.code = code;
        this.status = status;
        this.message = new L10n(en, hi);
    }

    /** The kebab-case value sent to clients. */
    public String code() {
        return code;
    }

    public HttpStatus status() {
        return status;
    }

    /** The default message, used when the thrower gives no more specific one. */
    public L10n message() {
        return message;
    }
}

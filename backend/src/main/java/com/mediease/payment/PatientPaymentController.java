package com.mediease.payment;

import com.mediease.common.error.ApiException;
import com.mediease.common.text.TextInputs;
import com.mediease.patient.CurrentPatient;
import com.mediease.payment.PaymentRepository.Filter;
import com.mediease.payment.PaymentRepository.Sort;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Clock;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The signed-in patient's payments and receipts, their family's visits included. <strong>All
 * simulated</strong>: no payment gateway is connected and no money moves. Any other patient's
 * payment is 404.
 */
@RestController
@RequestMapping("/api/patient/payments")
class PatientPaymentController {

    /** Upcoming pay-at-clinic visits listed with the payments. */
    static final int DUE_AT_CLINIC_LIMIT = 20;

    private final PaymentRepository payments;
    private final CurrentPatient currentPatient;
    private final Clock clock;

    PatientPaymentController(PaymentRepository payments, CurrentPatient currentPatient, Clock clock) {
        this.payments = payments;
        this.currentPatient = currentPatient;
        this.clock = clock;
    }

    /**
     * Payments newest first (or oldest first, or largest first), filtered by method, status and a
     * search of the doctor, booking code, reference and method. The summary covers every payment.
     */
    @GetMapping
    PaymentPage list(@AuthenticationPrincipal Jwt jwt,
                     @RequestParam(required = false)
                     @Pattern(regexp = "|upi|card|netbanking|wallet|pay-later", message = "Choose a payment method.")
                     String method,
                     @RequestParam(required = false)
                     @Pattern(regexp = "|success|failed|pending|refunded", message = "Choose a payment status.")
                     String status,
                     @RequestParam(required = false) @Size(max = 100, message = "Use at most 100 characters.") String q,
                     @RequestParam(defaultValue = "newest")
                     @Pattern(regexp = "newest|oldest|amount", message = "Choose newest, oldest or amount.") String sort,
                     @RequestParam(defaultValue = "0") @Min(0) @Max(1000) int page,
                     @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
        String patientId = currentPatient.require(jwt).id();
        Filter filter = new Filter(TextInputs.optional(method), TextInputs.optional(status), TextInputs.optional(q),
                Sort.of(sort), page, size);
        return new PaymentPage(payments.page(patientId, filter), page, size, payments.count(patientId, filter),
                payments.summary(patientId), payments.dueAtClinic(patientId, clock.instant(), DUE_AT_CLINIC_LIMIT));
    }

    /** One payment's receipt. */
    @GetMapping("/{id}")
    PaymentView receipt(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return payments.find(currentPatient.require(jwt).id(), id)
                .orElseThrow(() -> ApiException.notFound("Payment not found.", "भुगतान नहीं मिला।"));
    }
}

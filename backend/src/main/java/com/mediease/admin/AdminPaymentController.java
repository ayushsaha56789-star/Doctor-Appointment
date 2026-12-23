package com.mediease.admin;

import com.mediease.activity.ActivityLog.Actor;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/payments")
@Tag(name = "Admin payments", description = "Simulated payments and refunds. Refunds come from cancelling the appointment.")
class AdminPaymentController {

    private final CurrentAdmin current;
    private final PaymentQueries queries;
    private final Csv csv;

    AdminPaymentController(CurrentAdmin current, PaymentQueries queries, Csv csv) {
        this.current = current;
        this.queries = queries;
        this.csv = csv;
    }

    @GetMapping
    @Operation(summary = "Payments, newest first",
            description = "Every word of q must appear in the reference, booking code, patient, doctor or coupon. "
                    + "from and to are India dates of the payment. No real money moves: every payment is simulated.")
    AdminPaymentPage list(@AuthenticationPrincipal Jwt jwt,
                          @RequestParam(required = false) String q,
                          @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                          @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                          @Parameter(description = "success, failed, pending or refunded") @RequestParam(required = false) String status,
                          @Parameter(description = "upi, card, netbanking, wallet or pay-later") @RequestParam(required = false) String method,
                          @RequestParam(defaultValue = "0") int page,
                          @Parameter(description = "1 to 100, 12 by default") @RequestParam(required = false) Integer size) {
        current.require(jwt);
        return queries.page(where(q, from, to, status, method), page, Paging.size(size, PaymentQueries.PAGE_SIZE));
    }

    @GetMapping("/export")
    @Operation(summary = "The filtered payments as CSV", description = "At most 10,000 rows. The export is logged.")
    ResponseEntity<byte[]> export(@AuthenticationPrincipal Jwt jwt,
                                  @RequestParam(required = false) String q,
                                  @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                  @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                  @RequestParam(required = false) String status,
                                  @RequestParam(required = false) String method) {
        Actor actor = current.require(jwt);
        List<List<?>> rows = queries.list(where(q, from, to, status, method), Csv.MAX_ROWS, 0).stream()
                .<List<?>>map(p -> Arrays.asList(p.txnRef(), p.createdAt(), p.appointmentCode(), p.patientName(),
                        p.doctorName(), p.method(), p.status(), p.fee(), p.platformFee(), p.discount(), p.coupon(),
                        p.amount(), p.refundAmount(), p.refundedAt()))
                .toList();
        return csv.export(actor, "payments", "Payments",
                List.of("Reference", "Paid", "Booking", "Patient", "Doctor", "Method", "Status", "Fee", "Platform fee",
                        "Discount", "Coupon", "Amount", "Refund", "Refunded"),
                rows);
    }

    private static Where where(String q, LocalDate from, LocalDate to, String status, String method) {
        return PaymentQueries.where(Filters.query(q), from, to, Filters.oneOf("status", status, PaymentQueries.STATUSES),
                Filters.oneOf("method", method, PaymentQueries.METHODS));
    }
}

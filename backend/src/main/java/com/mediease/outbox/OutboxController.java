package com.mediease.outbox;

import com.mediease.common.text.TextInputs;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The email outbox, for admins: what MediEase would have emailed. Nothing was sent. */
@RestController
@RequestMapping("/api/admin/outbox")
@Tag(name = "Admin: email outbox", description = "Emails recorded instead of sent. One-time links are hidden.")
class OutboxController {

    /** A page of the outbox, and how many emails match in all. */
    record OutboxPage(List<OutboxEmail> items, int page, int size, int total) {
    }

    private final EmailOutbox outbox;

    OutboxController(EmailOutbox outbox) {
        this.outbox = outbox;
    }

    @GetMapping
    @Operation(summary = "Recorded emails, newest first",
            description = "Kept for 30 days. kind= one kind only: password-reset, password-changed or doctor-invite.")
    OutboxPage list(@RequestParam(required = false)
                    @Pattern(regexp = "|password-reset|password-changed|doctor-invite", message = "Choose an email kind.")
                    String kind,
                    @RequestParam(defaultValue = "0") @Min(0) @Max(1000) int page,
                    @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
        String only = TextInputs.optional(kind);
        return new OutboxPage(outbox.page(only, page, size), page, size, outbox.count(only));
    }
}

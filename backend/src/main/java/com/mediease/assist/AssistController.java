package com.mediease.assist;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Pattern;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * MediAssist, the rule-based assistant: fixed rules, no AI service and no API key. It is an
 * informational helper, not a doctor: it never diagnoses, prescribes or advises changing a
 * treatment, and points to emergency services when a message sounds urgent. Messages are not stored.
 */
@RestController
@RequestMapping("/api/assist")
@Tag(name = "MediAssist", description = "The rule-based assistant. Informational only, not a doctor; messages are not stored.")
class AssistController {

    private final AssistService assist;
    private final AssistThrottle throttle;

    AssistController(AssistService assist, AssistThrottle throttle) {
        this.assist = assist;
        this.throttle = throttle;
    }

    @GetMapping("/greeting")
    @Operation(summary = "The chat's opening state, signed in",
            description = "The welcome message uses the account's own facts: the next visit or dose for a patient, "
                    + "today's visits and open requests for a doctor, pending approvals for an admin.")
    AssistViews.Greeting greeting(@AuthenticationPrincipal Jwt jwt,
                                  @RequestParam(defaultValue = "en")
                                  @Pattern(regexp = "en|hi", message = "Choose en or hi.") String lang) {
        return assist.greeting(jwt.getSubject(), lang);
    }

    @PostMapping("/messages")
    @Operation(summary = "Ask MediAssist, signed in",
            description = "Answers can use the account's own appointments, doses and counts. At most 20 messages a "
                    + "minute per account.")
    AssistViews.Answer message(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody AssistMessage body) {
        throttle.account(jwt.getSubject());
        return assist.reply(jwt.getSubject(), body);
    }

    @GetMapping("/guest/greeting")
    @Operation(summary = "The chat's opening state without signing in")
    AssistViews.Greeting guestGreeting(@RequestParam(defaultValue = "en")
                                       @Pattern(regexp = "en|hi", message = "Choose en or hi.") String lang) {
        return assist.greeting(null, lang);
    }

    @PostMapping("/guest/messages")
    @Operation(summary = "Ask MediAssist without signing in",
            description = "No sign-in needed; no personal facts are used. At most 20 messages a minute per client address.")
    AssistViews.Answer guestMessage(@Valid @RequestBody AssistMessage body, HttpServletRequest request) {
        throttle.guest(request.getRemoteAddr());
        return assist.reply(null, body);
    }
}

package com.mediease.auth;

import com.mediease.common.api.ApiErrorResponse;
import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import com.mediease.common.error.ErrorResponses;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Sign-in for every role. Register, login, refresh, logout and the forgotten-password pair are
 * public; the rest need an access token. The refresh token is set and read only as the
 * {@code mediease_refresh} cookie.
 */
@RestController
@RequestMapping("/api/auth")
@Tag(name = "Auth", description = "Accounts and sign-in. Access tokens last 15 minutes; refresh with the cookie.")
class AuthController {

    private final AuthService auth;
    private final PasswordResetService resets;
    private final OriginCheck originCheck;
    private final RefreshCookie cookie;

    AuthController(AuthService auth, PasswordResetService resets, OriginCheck originCheck, RefreshCookie cookie) {
        this.auth = auth;
        this.resets = resets;
        this.originCheck = originCheck;
        this.cookie = cookie;
    }

    @PostMapping("/register")
    @Operation(summary = "Create a patient account and sign in")
    ResponseEntity<SessionResponse> register(@Valid @RequestBody RegisterRequest body, HttpServletRequest request) {
        return send(HttpStatus.CREATED, auth.register(body, request.getRemoteAddr()));
    }

    @PostMapping("/login")
    @Operation(summary = "Sign in with email and password",
            description = "Five wrong passwords within ten minutes lock the email for 15 minutes (429 rate-limited).")
    ResponseEntity<SessionResponse> login(@Valid @RequestBody LoginRequest body, HttpServletRequest request) {
        return send(HttpStatus.OK, auth.login(body, request.getRemoteAddr()));
    }

    @PostMapping("/refresh")
    @Operation(summary = "Get a new access token with the refresh cookie",
            description = "The cookie is replaced by a new one each time. 401 signed-out means: sign in again.")
    ResponseEntity<?> refresh(@Parameter(hidden = true) @CookieValue(name = RefreshCookie.NAME, required = false) String token,
                              HttpServletRequest request) {
        originCheck.require(request);
        try {
            return send(HttpStatus.OK, auth.refresh(token));
        } catch (ApiException ex) {
            if (ex.errorCode() != ErrorCode.SIGNED_OUT && ex.errorCode() != ErrorCode.SUSPENDED) {
                throw ex;
            }
            // The cookie is of no further use, so the browser should drop it.
            ApiErrorResponse error = ErrorResponses.body(ex.errorCode(), ex.localized(), ex.fields(), request);
            return ResponseEntity.status(ex.errorCode().status())
                    .header(HttpHeaders.SET_COOKIE, cookie.clear())
                    .cacheControl(CacheControl.noStore())
                    .body(error);
        }
    }

    @PostMapping("/logout")
    @Operation(summary = "Sign out: ends this sign-in and removes the cookie")
    ResponseEntity<Void> logout(@Parameter(hidden = true) @CookieValue(name = RefreshCookie.NAME, required = false) String token,
                                HttpServletRequest request) {
        originCheck.require(request);
        auth.logout(token);
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookie.clear()).build();
    }

    @GetMapping("/me")
    @Operation(summary = "The signed-in account")
    ResponseEntity<AccountView> me(@AuthenticationPrincipal Jwt jwt) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(auth.me(jwt.getSubject()));
    }

    @PostMapping("/change-password")
    @Operation(summary = "Change the password; other sign-ins of this account are ended", description = """
            Every access token and live stream issued before is refused from now on (401 signed-out), this \
            device's included, so use the new access token in the answer. The sign-in whose cookie came with the \
            request stays; the account's other sign-ins end. 409 conflict: the password was changed by another \
            request a moment ago (such as a double click), and this one changed nothing.""")
    ResponseEntity<SessionResponse> changePassword(@AuthenticationPrincipal Jwt jwt,
                                                   @Valid @RequestBody ChangePasswordRequest body,
                                                   @Parameter(hidden = true)
                                                   @CookieValue(name = RefreshCookie.NAME, required = false)
                                                   String token) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(auth.changePassword(jwt.getSubject(), body, token));
    }

    @PostMapping("/forgot-password")
    @Operation(summary = "Ask for a password-reset link (recorded in the email outbox, not sent)", description = """
            Always 202 with the same message, whether or not an account uses the email. For an active account, a \
            link to {app}/reset-password#token=... valid for 30 minutes is recorded in the outbox, at most 3 an \
            hour; asking again ends the earlier link. Counts toward the sign-in attempts of the address.""")
    ResponseEntity<PasswordResetService.ResetRequested> forgotPassword(@Valid @RequestBody ForgotPasswordRequest body,
                                                                       HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.ACCEPTED).cacheControl(CacheControl.noStore())
                .body(resets.forgotPassword(body, request.getRemoteAddr()));
    }

    @PostMapping("/reset-password")
    @Operation(summary = "Choose a new password with a reset link's token", description = """
            Ends every sign-in of the account, with its access tokens and live streams, and signs no one in: sign \
            in with the new password next. 400 reset-link-invalid: the link expired, was used or was replaced by a \
            newer one.""")
    ResponseEntity<Void> resetPassword(@Valid @RequestBody ResetPasswordRequest body, HttpServletRequest request) {
        resets.resetPassword(body, request.getRemoteAddr());
        // A sign-in in this browser has just ended, so its cookie is of no further use.
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookie.clear()).build();
    }

    @PutMapping("/onboarding")
    @Operation(summary = "Mark the welcome tour as done, or to be shown again")
    AccountView onboarding(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody OnboardingRequest body) {
        return auth.setOnboarded(jwt.getSubject(), body.done());
    }

    private static ResponseEntity<SessionResponse> send(HttpStatus status, AuthService.SignedIn signedIn) {
        return ResponseEntity.status(status)
                .header(HttpHeaders.SET_COOKIE, signedIn.setCookie())
                .cacheControl(CacheControl.noStore())
                .body(signedIn.body());
    }
}

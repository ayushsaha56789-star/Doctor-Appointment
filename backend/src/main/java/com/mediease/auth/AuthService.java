package com.mediease.auth;

import com.mediease.activity.ActivityLog;
import com.mediease.activity.ActivityLog.Actor;
import com.mediease.activity.ActivityLog.Level;
import com.mediease.common.api.L10n;
import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import com.mediease.common.id.Ids;
import com.mediease.common.time.ClinicTime;
import com.mediease.notification.NotificationStreams;
import com.mediease.notification.Notifications;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Accounts and sign-in, with the prototype's rules ({@code src/app/services/auth.service.ts}):
 * only patients register; a suspended account cannot sign in; every sign-in, registration and
 * sign-out is written to the activity log.
 * <p>
 * Failed sign-ins are logged outside any transaction, so the record stays even though the
 * request fails.
 */
@Service
public class AuthService {

    private static final LocalDate EARLIEST_DOB = LocalDate.of(1900, 1, 1);
    static final L10n CHANGED_MEANWHILE = L10n.of(
            "Your password was changed a moment ago, so this change was not made. If you are asked to sign in, use "
                    + "your newest password.",
            "आपका पासवर्ड अभी-अभी बदला गया है, इसलिए यह बदलाव नहीं किया गया। साइन इन करने को कहा जाए, तो अपना "
                    + "सबसे नया पासवर्ड इस्तेमाल करें।");

    private final AccountRepository accounts;
    private final RefreshTokens refreshTokens;
    private final AccessTokens accessTokens;
    private final RefreshCookie cookie;
    private final LoginThrottle throttle;
    private final ActivityLog activity;
    private final PasswordEncoder passwords;
    private final AuthProperties properties;
    private final AccountEmails emails;
    private final Notifications notifications;
    private final NotificationStreams streams;
    private final AccountStatusCache accountStatus;
    private final Clock clock;
    private final TransactionTemplate tx;
    /** Checked when no account has the email, so a sign-in takes about as long either way. */
    private final String unusedHash;

    AuthService(AccountRepository accounts, RefreshTokens refreshTokens, AccessTokens accessTokens, RefreshCookie cookie,
                LoginThrottle throttle, ActivityLog activity, PasswordEncoder passwords, AuthProperties properties,
                AccountEmails emails, Notifications notifications, NotificationStreams streams,
                AccountStatusCache accountStatus, Clock clock, PlatformTransactionManager transactionManager) {
        this.accounts = accounts;
        this.refreshTokens = refreshTokens;
        this.accessTokens = accessTokens;
        this.cookie = cookie;
        this.throttle = throttle;
        this.activity = activity;
        this.passwords = passwords;
        this.properties = properties;
        this.emails = emails;
        this.notifications = notifications;
        this.streams = streams;
        this.accountStatus = accountStatus;
        this.clock = clock;
        this.tx = new TransactionTemplate(transactionManager);
        byte[] random = new byte[24];
        new SecureRandom().nextBytes(random);
        this.unusedHash = passwords.encode(Base64.getEncoder().encodeToString(random));
    }

    /** A successful sign-in: the response body and the {@code Set-Cookie} value for the refresh token. */
    record SignedIn(SessionResponse body, String setCookie) {
    }

    SignedIn register(RegisterRequest in, String clientAddress) {
        throttle.countAttempt(clientAddress);
        Map<String, String> problems = new LinkedHashMap<>();
        LocalDate today = ClinicTime.today(clock, ClinicTime.INDIA);
        if (in.dob().isAfter(today)) {
            problems.put("dob", "Your date of birth can’t be in the future.");
        } else if (in.dob().isBefore(EARLIEST_DOB)) {
            problems.put("dob", "Enter a date of birth after 1900.");
        }
        if (Inputs.tooLongForBcrypt(in.password())) {
            problems.put("password", "This password is too long.");
        }
        if (!problems.isEmpty()) {
            throw ApiException.invalidFields(problems);
        }
        if (accounts.emailTaken(in.email())) {
            throw new ApiException(ErrorCode.EMAIL_TAKEN);
        }
        String hash = passwords.encode(in.password());
        Instant now = clock.instant();
        String userId = Ids.newId("u");
        AccountRepository.NewPatient patient =
                new AccountRepository.NewPatient(in.name(), in.email(), in.phone(), in.gender(), in.dob(), in.city());
        // A racing registration with the same email fails on ux_users_email and gets email-taken too.
        return tx.execute(status -> {
            accounts.insertPatient(userId, Ids.newId("p"), patient, hash, now);
            activity.record(new Actor(userId, in.name(), Role.PATIENT.value()), "user.registered", in.name());
            return signIn(userId, in.rememberOrDefault());
        });
    }

    SignedIn login(LoginRequest in, String clientAddress) {
        throttle.countAttempt(clientAddress);
        throttle.checkEmail(in.email());
        Optional<Account> found = accounts.findByEmail(in.email());
        boolean matches;
        if (found.isEmpty() || Inputs.tooLongForBcrypt(in.password())) {
            passwords.matches("not-the-password", unusedHash);
            matches = false;
        } else {
            matches = passwords.matches(in.password(), found.get().passwordHash());
        }
        if (!matches) {
            LoginThrottle.Failure failure = throttle.recordFailure(in.email());
            found.ifPresent(account -> logFailure(account, failure));
            throw new ApiException(ErrorCode.INVALID_CREDENTIALS);
        }
        Account account = found.get();
        throttle.recordSuccess(in.email());
        if (!account.active()) {
            throw new ApiException(ErrorCode.SUSPENDED);
        }
        String rehash = passwords.upgradeEncoding(account.passwordHash()) ? passwords.encode(in.password()) : null;
        return tx.execute(status -> {
            // The account stays locked until the sign-in is saved. A password change sent meanwhile
            // either comes first, and the password just checked is refused here, or waits and then
            // ends this sign-in with the others.
            if (!accounts.lockIfPasswordIs(account.id(), account.passwordHash())) {
                throw new ApiException(ErrorCode.INVALID_CREDENTIALS);
            }
            if (rehash != null) {
                accounts.rehashPassword(account.id(), rehash);
            }
            return signIn(account.id(), in.rememberOrDefault());
        });
    }

    /** Swaps a refresh token for a new one and a new access token. */
    SignedIn refresh(String token) {
        RefreshTokens.Stored stored = refreshTokens.find(token).orElseThrow(AuthService::signedOut);
        switch (refreshTokens.judge(stored)) {
            case INVALID -> throw signedOut();
            case REUSED -> {
                refreshTokens.revokeFamily(stored.familyId());
                accounts.findById(stored.userId()).ifPresent(account -> activity.record(Actor.SYSTEM,
                        "auth.token-reused", "Account of a " + account.role().value(),
                        "A sign-in token was used twice, so that sign-in was ended", Level.WARNING));
                throw signedOut();
            }
            case FRESH, JUST_ROTATED -> {
                // Carry on below.
            }
        }
        Account account = accounts.findById(stored.userId()).orElseThrow(AuthService::signedOut);
        if (!account.active()) {
            refreshTokens.revokeFamily(stored.familyId());
            throw new ApiException(ErrorCode.SUSPENDED);
        }
        return tx.execute(status -> {
            // Read again under a share lock held until the new token is saved: a password change or
            // suspension sent meanwhile waits, then ends the new token with the others. Without it,
            // the new token could be saved just after they ended the sign-ins and outlive them.
            Account current = accounts.findShared(stored.userId()).filter(Account::active)
                    .orElseThrow(AuthService::signedOut);
            return refreshTokens.rotate(stored).map(next -> session(current, next))
                    .orElseThrow(AuthService::signedOut);
        });
    }

    /** Ends the sign-in the token belongs to. Unknown or already ended tokens are ignored. */
    void logout(String token) {
        refreshTokens.find(token).filter(stored -> stored.revokedAt() == null).ifPresent(stored -> {
            refreshTokens.revokeFamily(stored.familyId());
            accounts.findById(stored.userId())
                    .ifPresent(account -> activity.record(actor(account), "user.logout", account.name()));
        });
    }

    AccountView me(String userId) {
        return AccountView.of(accounts.findById(userId).orElseThrow(AuthService::signedOut));
    }

    /**
     * Changes the password and ends the account's other sign-ins: their refresh tokens are revoked,
     * and every access token and live stream issued before is refused from now on. The sign-in whose
     * cookie came with the request stays, and the answer carries its new access token. The owner
     * gets a notification and an email (recorded in the outbox, not sent).
     */
    SessionResponse changePassword(String userId, ChangePasswordRequest in, String currentRefreshToken) {
        if (Inputs.tooLongForBcrypt(in.newPassword())) {
            throw ApiException.invalidFields(Map.of("newPassword", "This password is too long."));
        }
        Account account = accounts.findById(userId).orElseThrow(AuthService::signedOut);
        if (Inputs.tooLongForBcrypt(in.currentPassword())
                || !passwords.matches(in.currentPassword(), account.passwordHash())) {
            throw new ApiException(ErrorCode.WRONG_PASSWORD);
        }
        Optional<RefreshTokens.Stored> kept = refreshTokens.find(currentRefreshToken)
                .filter(stored -> stored.userId().equals(userId));
        String keepFamily = kept.map(RefreshTokens.Stored::familyId).orElse(null);
        String hash = passwords.encode(in.newPassword());
        Account changed = tx.execute(status -> {
            // Only if the password is still the one just checked. Of two changes sent at once (a
            // double click), the second is refused instead of answered with a token the first ended.
            int tokenVersion = accounts.replacePassword(userId, account.passwordHash(), hash)
                    .orElseThrow(() -> new ApiException(ErrorCode.CONFLICT, CHANGED_MEANWHILE));
            // Before the notification, so the streams it would reach end without it.
            streams.signedOut(userId, tokenVersion);
            refreshTokens.revokeAllFor(userId, keepFamily);
            activity.record(actor(account), "user.password-changed", account.name());
            notifications.push(userId, Notifications.Type.ACCOUNT,
                    L10n.of("Your password was changed", "आपका पासवर्ड बदल दिया गया"),
                    L10n.of("Your other sign-ins were ended. If this wasn’t you, reset your password and contact support.",
                            "आपके बाकी साइन-इन बंद कर दिए गए। अगर यह आपने नहीं किया, तो पासवर्ड रीसेट करें और सहायता "
                                    + "से संपर्क करें।"),
                    null);
            emails.passwordChanged(account, false);
            return accounts.findById(userId).orElseThrow();
        });
        accountStatus.evict(userId);
        return body(changed, kept.map(RefreshTokens.Stored::remember).orElse(false));
    }

    AccountView setOnboarded(String userId, boolean done) {
        accounts.setOnboarded(userId, done);
        return me(userId);
    }

    /** Records the sign-in and starts a new refresh-token family. Runs inside the caller's transaction. */
    private SignedIn signIn(String userId, boolean remember) {
        accounts.recordLogin(userId, clock.instant());
        refreshTokens.deleteExpired(userId);
        RefreshTokens.Issued refresh = refreshTokens.startFamily(userId, remember);
        Account account = accounts.findById(userId).orElseThrow();
        activity.record(actor(account), "user.login", account.name());
        return session(account, refresh);
    }

    private SignedIn session(Account account, RefreshTokens.Issued refresh) {
        return new SignedIn(body(account, refresh.remember()), cookie.issue(refresh));
    }

    /** A new access token for the account as it stands, with the account. */
    private SessionResponse body(Account account, boolean remember) {
        AccessTokens.Issued access = accessTokens.issue(account);
        return new SessionResponse(access.value(), "Bearer", access.expiresInSeconds(), access.expiresAt(), remember,
                AccountView.of(account));
    }

    private void logFailure(Account account, LoginThrottle.Failure failure) {
        int n = failure.count();
        activity.record(Actor.SYSTEM, "auth.failed-login", account.email(),
                "Wrong password (" + n + (n == 1 ? " attempt)" : " attempts)"), Level.WARNING);
        if (failure.lockedNow()) {
            activity.record(Actor.SYSTEM, "auth.locked", "Account of a " + account.role().value(),
                    properties.maxFailedLogins() + " failed logins in " + properties.failureWindow().toMinutes()
                            + " minutes — locked for " + properties.lockout().toMinutes() + " minutes",
                    Level.CRITICAL);
        }
    }

    private static Actor actor(Account account) {
        return new Actor(account.id(), account.name(), account.role().value());
    }

    private static ApiException signedOut() {
        return new ApiException(ErrorCode.SIGNED_OUT);
    }
}

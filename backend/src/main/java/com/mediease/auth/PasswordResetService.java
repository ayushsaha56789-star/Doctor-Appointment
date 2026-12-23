package com.mediease.auth;

import com.mediease.activity.ActivityLog;
import com.mediease.activity.ActivityLog.Actor;
import com.mediease.activity.ActivityLog.Level;
import com.mediease.common.api.L10n;
import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import com.mediease.notification.NotificationStreams;
import com.mediease.notification.Notifications;
import java.time.Clock;
import java.time.Duration;
import java.util.Map;
import java.util.Optional;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Forgotten passwords. Asking for a link answers the same way whether or not an account uses the
 * email, so the form cannot be used to find accounts. The link is recorded in the email outbox,
 * not sent, with its token hidden there ({@link AccountEmails}); in local development the log shows
 * it in full. Using the link sets the new password and ends every sign-in of the account, but
 * signs no one in: the owner signs in with the new password.
 */
@Service
class PasswordResetService {

    private static final Duration HOUR = Duration.ofHours(1);

    /** The answer to a reset request, whatever happened. */
    record ResetRequested(L10n message) {
    }

    private final AccountRepository accounts;
    private final PasswordResets resets;
    private final RefreshTokens refreshTokens;
    private final AccountEmails emails;
    private final Notifications notifications;
    private final NotificationStreams streams;
    private final AccountStatusCache accountStatus;
    private final LoginThrottle throttle;
    private final ActivityLog activity;
    private final PasswordEncoder passwords;
    private final PasswordResetProperties properties;
    private final Clock clock;
    private final TransactionTemplate tx;
    private final ResetRequested requested;

    PasswordResetService(AccountRepository accounts, PasswordResets resets, RefreshTokens refreshTokens,
                         AccountEmails emails, Notifications notifications, NotificationStreams streams,
                         AccountStatusCache accountStatus, LoginThrottle throttle, ActivityLog activity,
                         PasswordEncoder passwords, PasswordResetProperties properties, Clock clock,
                         PlatformTransactionManager transactionManager) {
        this.accounts = accounts;
        this.resets = resets;
        this.refreshTokens = refreshTokens;
        this.emails = emails;
        this.notifications = notifications;
        this.streams = streams;
        this.accountStatus = accountStatus;
        this.throttle = throttle;
        this.activity = activity;
        this.passwords = passwords;
        this.properties = properties;
        this.clock = clock;
        this.tx = new TransactionTemplate(transactionManager);
        long minutes = properties.ttl().toMinutes();
        this.requested = new ResetRequested(L10n.of(
                "If an account uses this email, a reset link valid for " + minutes + " minutes has been recorded "
                        + "for it. This demo sends no email.",
                "अगर इस ईमेल से कोई खाता है, तो उसके लिए " + minutes + " मिनट तक चलने वाला रीसेट लिंक दर्ज कर "
                        + "लिया गया है। यह डेमो कोई ईमेल नहीं भेजता।"));
    }

    /**
     * Records a reset link for an active account with this email, at most {@code maxPerHour} an
     * hour. Unknown emails, suspended accounts and requests over the limit get the same answer.
     */
    ResetRequested forgotPassword(ForgotPasswordRequest in, String clientAddress) {
        throttle.countAttempt(clientAddress);
        Optional<Account> found = accounts.findByEmail(in.email()).filter(Account::active);
        found.ifPresent(account -> {
            if (resets.issuedSince(account.id(), clock.instant().minus(HOUR)) >= properties.maxPerHour()) {
                activity.record(Actor.SYSTEM, "auth.reset-limited", "Account of a " + account.role().value(),
                        "More than " + properties.maxPerHour() + " reset links asked for within an hour; "
                                + "no new link recorded", Level.WARNING);
                return;
            }
            tx.executeWithoutResult(status -> {
                PasswordResets.Issued issued = resets.issue(account.id());
                emails.passwordReset(account, issued.token(), properties.ttl());
                activity.record(Actor.SYSTEM, "user.reset-requested", account.name());
            });
        });
        return requested;
    }

    /**
     * Sets a new password with a reset token. The token, the account's other reset tokens and all
     * its sign-ins end: refresh tokens are revoked, and access tokens and live streams issued before
     * are refused from now on. The owner gets a notification and an email (in the outbox). A used,
     * expired or unknown token is refused with {@code reset-link-invalid}, and nothing changes.
     */
    void resetPassword(ResetPasswordRequest in, String clientAddress) {
        throttle.countAttempt(clientAddress);
        if (Inputs.tooLongForBcrypt(in.newPassword())) {
            throw ApiException.invalidFields(Map.of("newPassword", "This password is too long."));
        }
        // Hashing is slow on purpose, so it happens before the transaction starts.
        String hash = passwords.encode(in.newPassword());
        Account account = tx.execute(status -> {
            Account owner = resets.consume(in.token())
                    .flatMap(accounts::findById)
                    .orElseThrow(() -> new ApiException(ErrorCode.RESET_LINK_INVALID));
            if (!owner.active()) {
                throw new ApiException(ErrorCode.SUSPENDED);
            }
            // Before the notification, so the streams it would reach end without it.
            streams.signedOut(owner.id(), accounts.replacePassword(owner.id(), hash));
            refreshTokens.revokeAllFor(owner.id(), null);
            resets.endAll(owner.id());
            activity.record(new Actor(owner.id(), owner.name(), owner.role().value()), "user.password-reset",
                    owner.name());
            notifications.push(owner.id(), Notifications.Type.ACCOUNT,
                    L10n.of("Your password was reset", "आपका पासवर्ड रीसेट किया गया"),
                    L10n.of("Your password was reset with a one-time link, and every sign-in was ended. If this "
                                    + "wasn’t you, contact support.",
                            "आपका पासवर्ड एक बार चलने वाले लिंक से रीसेट किया गया और सभी साइन-इन बंद कर दिए गए। अगर "
                                    + "यह आपने नहीं किया, तो सहायता से संपर्क करें।"),
                    null, true);
            emails.passwordChanged(owner, true);
            return owner;
        });
        accountStatus.evict(account.id());
        // The owner proved they read the account's email, so a sign-in lock on it is lifted.
        throttle.recordSuccess(account.email());
    }
}

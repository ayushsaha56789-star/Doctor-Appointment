package com.mediease.auth;

import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import com.mediease.common.id.Ids;
import com.mediease.notification.NotificationStreams;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.util.Base64;
import java.util.Optional;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * What an admin may do to an account, for the admin pages, which check who is asking and record
 * the activity: suspend or reactivate it, record a reset link for it, and open a doctor's account
 * with an invitation in place of a password. Each runs in the caller's transaction.
 */
@Service
public class AccountAdmin {

    /** How long a new doctor's invitation link works. */
    public static final Duration INVITE_VALID_FOR = Duration.ofDays(7);

    private static final SecureRandom RANDOM = new SecureRandom();

    private final AccountRepository accounts;
    private final RefreshTokens refreshTokens;
    private final PasswordResets resets;
    private final AccountEmails emails;
    private final NotificationStreams streams;
    private final AccountStatusCache accountStatus;
    private final PasswordResetProperties properties;
    private final PasswordEncoder passwords;
    private final Clock clock;

    AccountAdmin(AccountRepository accounts, RefreshTokens refreshTokens, PasswordResets resets,
                 AccountEmails emails, NotificationStreams streams, AccountStatusCache accountStatus,
                 PasswordResetProperties properties, PasswordEncoder passwords, Clock clock) {
        this.accounts = accounts;
        this.refreshTokens = refreshTokens;
        this.resets = resets;
        this.emails = emails;
        this.streams = streams;
        this.accountStatus = accountStatus;
        this.properties = properties;
        this.passwords = passwords;
        this.clock = clock;
    }

    /**
     * Suspends ({@code suspended}) or reactivates ({@code active}) an account. Either way its
     * sign-ins end: its refresh tokens are revoked and, once the transaction commits, the access
     * tokens and live streams issued before are refused. A suspended account cannot sign in or
     * use a reset link.
     *
     * @return false, changing nothing, when the account already has this status or does not exist
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean setStatus(String userId, String status) {
        if (!Account.ACTIVE.equals(status) && !"suspended".equals(status)) {
            throw new IllegalArgumentException("Unknown account status " + status);
        }
        Optional<Integer> tokenVersion = accounts.replaceStatus(userId, status);
        if (tokenVersion.isEmpty()) {
            return false;
        }
        streams.signedOut(userId, tokenVersion.get());
        refreshTokens.revokeAllFor(userId, null);
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                accountStatus.evict(userId);
            }
        });
        return true;
    }

    /**
     * Records a reset link for an active account in the email outbox, as a forgotten-password
     * request does. The password and sign-ins stay as they are until the link is used.
     *
     * @return false, recording nothing, when no account has this id or it is suspended
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean sendPasswordReset(String userId) {
        Optional<Account> account = accounts.findById(userId).filter(Account::active);
        account.ifPresent(owner -> emails.passwordReset(owner, resets.issue(owner.id()).token(), properties.ttl()));
        return account.isPresent();
    }

    /**
     * Opens a doctor's account with a password nobody knows, and records an invitation in the
     * outbox: a one-time link, valid for {@link #INVITE_VALID_FOR}, to choose one. The caller
     * adds the {@code doctors} row, with this user id, in the same transaction.
     *
     * @param email lower-case
     * @param phone may be null
     * @return the new user id
     * @throws ApiException {@code email-taken} when an account already uses the email
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public String createDoctor(String name, String email, String phone) {
        if (accounts.emailTaken(email)) {
            throw new ApiException(ErrorCode.EMAIL_TAKEN);
        }
        byte[] secret = new byte[32];
        RANDOM.nextBytes(secret);
        String userId = Ids.newId("u");
        // A racing request with the same email fails on ux_users_email and gets email-taken too.
        accounts.insertDoctor(userId, name, email, phone,
                passwords.encode(Base64.getEncoder().encodeToString(secret)), clock.instant());
        Account account = accounts.findById(userId).orElseThrow();
        emails.doctorInvite(account, resets.issue(userId, INVITE_VALID_FOR).token(), INVITE_VALID_FOR);
        return userId;
    }
}

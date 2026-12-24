package com.mediease.auth;

import com.mediease.outbox.EmailOutbox;
import com.mediease.outbox.MailProperties;
import java.time.Duration;
import org.springframework.stereotype.Component;

/**
 * The emails about an account's password, in English and then Hindi. They are recorded in the
 * outbox, never sent ({@link EmailOutbox}).
 */
@Component
class AccountEmails {

    static final String PASSWORD_RESET = "password-reset";
    static final String PASSWORD_CHANGED = "password-changed";
    static final String DOCTOR_INVITE = "doctor-invite";
    /** The app's page that reads the token from the link's fragment, which browsers never send to a server. */
    static final String RESET_PAGE = "/reset-password#token=";

    private static final String NOT_SENT = """
            —
            MediEase is a demo: this email was recorded, not sent.
            MediEase एक डेमो है: यह ईमेल दर्ज किया गया, भेजा नहीं गया।""";

    private final EmailOutbox outbox;
    private final MailProperties mail;

    AccountEmails(EmailOutbox outbox, MailProperties mail) {
        this.outbox = outbox;
        this.mail = mail;
    }

    /** The reset link, with the token hidden in the outbox's copy. */
    void passwordReset(Account account, String token, Duration validFor) {
        String link = mail.link(RESET_PAGE + token);
        long minutes = validFor.toMinutes();
        String body = """
                Hello %1$s,

                Someone asked to reset the password of your MediEase account. If it was you, open this \
                link within %2$d minutes to choose a new password. It works once:

                %3$s

                If it wasn't you, you can ignore this email. Your password stays the same.

                नमस्ते %1$s,

                किसी ने आपके MediEase खाते का पासवर्ड रीसेट करने को कहा है। अगर यह आप थे, तो नया पासवर्ड \
                चुनने के लिए %2$d मिनट के भीतर यह लिंक खोलें। यह एक ही बार काम करता है:

                %3$s

                अगर यह आप नहीं थे, तो इस ईमेल को अनदेखा कर दें। आपका पासवर्ड नहीं बदलेगा।

                """.formatted(account.name(), minutes, link) + NOT_SENT;
        outbox.record(account.id(), account.email(), PASSWORD_RESET,
                "Reset your MediEase password / अपना MediEase पासवर्ड रीसेट करें", body, token);
    }

    /** A new doctor's invitation: a one-time link to choose their password, hidden in the outbox's copy. */
    void doctorInvite(Account account, String token, Duration validFor) {
        String link = mail.link(RESET_PAGE + token);
        long days = validFor.toDays();
        String body = """
                Hello %1$s,

                A MediEase admin opened a doctor's account for you with this email. Open this link within \
                %2$d days to choose your password. It works once:

                %3$s

                After that, sign in with this email and your new password. If the link has expired, use \
                "Forgot password" on the sign-in page.

                नमस्ते %1$s,

                MediEase के एक एडमिन ने इस ईमेल से आपके लिए डॉक्टर का खाता खोला है। अपना पासवर्ड चुनने के \
                लिए %2$d दिनों के भीतर यह लिंक खोलें। यह एक ही बार काम करता है:

                %3$s

                इसके बाद इस ईमेल और अपने नए पासवर्ड से साइन इन करें। अगर लिंक की समय-सीमा ख़त्म हो गई हो, \
                तो साइन-इन पेज पर "पासवर्ड भूल गए" चुनें।

                """.formatted(account.name(), days, link) + NOT_SENT;
        outbox.record(account.id(), account.email(), DOCTOR_INVITE,
                "You're invited to MediEase / MediEase पर आपका स्वागत है", body, token);
    }

    /** Tells the account owner that the password changed, with a reset link or in the app's settings. */
    void passwordChanged(Account account, boolean withResetLink) {
        String how = withResetLink ? "with a reset link" : "in your account settings";
        String howHi = withResetLink ? "रीसेट लिंक से" : "आपकी खाता सेटिंग में";
        String body = """
                Hello %1$s,

                The password of your MediEase account was changed %2$s, and your other sign-ins were \
                ended. If you didn't do this, reset your password now and contact MediEase support.

                नमस्ते %1$s,

                आपके MediEase खाते का पासवर्ड %3$s बदला गया, और आपके बाकी साइन-इन बंद कर दिए गए। \
                अगर यह आपने नहीं किया, तो अभी अपना पासवर्ड रीसेट करें और MediEase सहायता से संपर्क करें।

                """.formatted(account.name(), how, howHi) + NOT_SENT;
        outbox.record(account.id(), account.email(), PASSWORD_CHANGED,
                "Your MediEase password was changed / आपका MediEase पासवर्ड बदल दिया गया", body);
    }
}

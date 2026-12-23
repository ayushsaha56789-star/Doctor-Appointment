package com.mediease.notification;

import com.mediease.common.api.L10n;
import java.time.Instant;

/**
 * One in-app notification, the same shape as the app's {@code AppNotification}.
 *
 * @param type     appointment, request, reminder, medicine, payment, prescription, record, review,
 *                 account or system
 * @param link     where the app goes when it is opened, if anywhere
 * @param priority normal, or high for something that needs attention
 */
public record NotificationView(String id, String type, L10n title, L10n body, Instant createdAt, boolean read,
                               String link, String priority) {
}

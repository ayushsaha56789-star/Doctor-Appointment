package com.mediease.notification;

import java.util.List;
import java.util.Map;

/**
 * One page of the signed-in account's notifications, newest first, with the counts the
 * notifications page shows. {@code page} counts from 0.
 *
 * @param total  notifications that match the filters
 * @param all    every notification of the account
 * @param unread every unread notification of the account
 * @param types  how many there are of each type, among all of them or, with {@code show=unread},
 *               among the unread ones; types with none are left out
 */
public record NotificationPage(List<NotificationView> items, int page, int size, int total, int all, int unread,
                               Map<String, Integer> types) {
}

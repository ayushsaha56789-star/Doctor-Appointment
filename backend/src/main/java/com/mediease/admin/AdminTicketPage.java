package com.mediease.admin;

import com.mediease.ticket.TicketView;
import java.util.List;
import java.util.Map;

/**
 * One page of the support tickets list. No email is sent: support answers inside the app.
 *
 * @param total    tickets matching the filters
 * @param statuses every ticket, by status
 */
record AdminTicketPage(List<TicketView> items, int page, int size, int total, Map<String, Integer> statuses) {
}

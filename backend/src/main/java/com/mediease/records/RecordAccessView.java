package com.mediease.records;

import java.time.Instant;

/**
 * One time a doctor opened a shared record or downloaded its file.
 *
 * @param action viewed or downloaded
 */
public record RecordAccessView(String doctorId, String name, String action, Instant at) {
}

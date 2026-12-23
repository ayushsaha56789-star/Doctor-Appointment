package com.mediease.records;

/**
 * A record's file.
 *
 * @param size   bytes
 * @param stored whether the server holds the file itself; DEMO DATA records list a file but hold none
 */
public record RecordFileView(String name, long size, String mime, boolean stored) {
}

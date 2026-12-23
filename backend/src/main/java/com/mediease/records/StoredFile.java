package com.mediease.records;

/** A record's file, ready to send. */
record StoredFile(String name, String mime, byte[] content) {
}

package com.mediease.records;

import java.time.Instant;
import java.util.Optional;

/**
 * Where record files are kept. This version keeps them in the database ({@link DbRecordFileStore});
 * an object store could replace it without changing the API.
 */
interface RecordFileStore {

    /** Stores or replaces the file of a record. */
    void put(String recordId, byte[] content, Instant now);

    Optional<byte[]> get(String recordId);

    void delete(String recordId);

    /** Bytes stored for all records of a patient account, family members included. */
    long usedBytes(String patientId);

    /** Bytes stored for one record, 0 when it has no stored file. */
    long size(String recordId);
}

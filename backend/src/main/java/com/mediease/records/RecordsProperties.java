package com.mediease.records;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.util.unit.DataSize;

/**
 * {@code mediease.records.*}: limits on record files.
 *
 * @param maxFileSize       the largest file one record may have
 * @param storagePerPatient the total size of the files one patient account may keep, family members included
 */
@ConfigurationProperties("mediease.records")
public record RecordsProperties(DataSize maxFileSize, DataSize storagePerPatient) {

    public RecordsProperties {
        maxFileSize = maxFileSize == null ? DataSize.ofMegabytes(10) : maxFileSize;
        storagePerPatient = storagePerPatient == null ? DataSize.ofMegabytes(50) : storagePerPatient;
    }
}

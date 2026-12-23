package com.mediease.records;

/** A checked upload: a safe name, the type found in its bytes, and the bytes. */
record UploadedFile(String name, FileType type, byte[] content) {

    long size() {
        return content.length;
    }
}

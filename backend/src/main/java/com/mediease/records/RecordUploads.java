package com.mediease.records;

import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import java.io.IOException;
import java.util.Map;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

/** Checks an uploaded record file: its size, and its type from its first bytes. */
@Component
class RecordUploads {

    private final RecordsProperties properties;

    RecordUploads(RecordsProperties properties) {
        this.properties = properties;
    }

    /** 413 too-large, 400 on {@code file} when empty, 415 bad-type when not a PDF, PNG, JPEG or WebP. */
    UploadedFile check(MultipartFile file) {
        if (file.getSize() > properties.maxFileSize().toBytes()) {
            throw new ApiException(ErrorCode.TOO_LARGE);
        }
        if (file.isEmpty()) {
            throw ApiException.invalidFields(Map.of("file", "This file is empty."));
        }
        byte[] content;
        try {
            content = file.getBytes();
        } catch (IOException ex) {
            throw new ApiException(ErrorCode.MALFORMED_REQUEST);
        }
        FileType type = FileType.detect(content).orElseThrow(() -> new ApiException(ErrorCode.BAD_TYPE));
        return new UploadedFile(FileNames.safe(file.getOriginalFilename(), type), type, content);
    }
}

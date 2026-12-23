package com.mediease.records;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Optional;
import java.util.Set;

/**
 * The file types a record may have, recognised from the file's first bytes. The name and the
 * type the browser declares are not trusted: a program renamed to report.pdf is refused.
 */
enum FileType {

    PDF("application/pdf", "pdf", Set.of("pdf")),
    PNG("image/png", "png", Set.of("png")),
    JPEG("image/jpeg", "jpg", Set.of("jpg", "jpeg")),
    WEBP("image/webp", "webp", Set.of("webp"));

    private static final byte[] PDF_MAGIC = "%PDF-".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] PNG_MAGIC = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'};
    private static final byte[] JPEG_MAGIC = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF};
    private static final byte[] RIFF = "RIFF".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] WEBP_MARK = "WEBP".getBytes(StandardCharsets.US_ASCII);

    private final String mime;
    private final String extension;
    private final Set<String> extensions;

    FileType(String mime, String extension, Set<String> extensions) {
        this.mime = mime;
        this.extension = extension;
        this.extensions = extensions;
    }

    String mime() {
        return mime;
    }

    /** The usual file extension, without the dot. */
    String extension() {
        return extension;
    }

    /** Whether a file name ending in {@code ext} (lower case, no dot) fits this type. */
    boolean accepts(String ext) {
        return extensions.contains(ext);
    }

    static Optional<FileType> detect(byte[] content) {
        if (startsWith(content, PDF_MAGIC, 0)) {
            return Optional.of(PDF);
        }
        if (startsWith(content, PNG_MAGIC, 0)) {
            return Optional.of(PNG);
        }
        if (startsWith(content, JPEG_MAGIC, 0)) {
            return Optional.of(JPEG);
        }
        if (startsWith(content, RIFF, 0) && startsWith(content, WEBP_MARK, 8)) {
            return Optional.of(WEBP);
        }
        return Optional.empty();
    }

    private static boolean startsWith(byte[] content, byte[] prefix, int offset) {
        return content.length >= offset + prefix.length
                && Arrays.equals(content, offset, offset + prefix.length, prefix, 0, prefix.length);
    }
}

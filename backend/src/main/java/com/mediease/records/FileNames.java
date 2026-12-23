package com.mediease.records;

import java.util.Locale;

/** File names as the server keeps them: no folders, no control characters, the right extension. */
final class FileNames {

    static final int MAX_LENGTH = 255;

    private FileNames() {
    }

    /**
     * The name to store for an upload of {@code type}. Any folder part is dropped, characters that
     * are unsafe in a download name are removed, and the extension is set to match the type
     * (a JPEG may keep .jpeg).
     */
    static String safe(String original, FileType type) {
        String name = original == null ? "" : original;
        name = name.substring(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
        name = name.replaceAll("[\\p{Cntrl}\\p{Zl}\\p{Zp}\"<>:|?*]", "").strip().replaceAll("^\\.+", "").strip();
        String base = name;
        String ext = "";
        int dot = name.lastIndexOf('.');
        if (dot > 0) {
            base = name.substring(0, dot).strip();
            ext = name.substring(dot + 1).toLowerCase(Locale.ROOT);
        }
        if (base.isEmpty()) {
            base = "record";
        }
        String extension = type.accepts(ext) ? ext : type.extension();
        int room = MAX_LENGTH - extension.length() - 1;
        if (base.codePointCount(0, base.length()) > room) {
            base = base.substring(0, base.offsetByCodePoints(0, room)).strip();
        }
        return base + "." + extension;
    }
}

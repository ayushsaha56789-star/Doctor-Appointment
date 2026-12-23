package com.mediease.common.web;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.core.io.Resource;
import org.springframework.core.io.ResourceLoader;
import org.springframework.stereotype.Component;

/**
 * The {@code Content-Security-Policy} sent with every response. Scripts run only from this origin.
 * The packaged app's {@code index.html} has one small inline script (the build's stylesheet
 * loader), so that script's SHA-256 hash is read from the file at start-up and allowed too:
 * a rebuilt app keeps working without editing this class.
 * <ul>
 *   <li>Styles allow {@code 'unsafe-inline'}: Angular adds each component's styles as a
 *       {@code <style>} element, and Leaflet and the charts set inline styles.</li>
 *   <li>Images and frames allow {@code data:} and {@code blob:} for uploaded records and their
 *       previews; map tiles come from OpenStreetMap.</li>
 *   <li>{@code object-src} allows {@code blob:} so a record's PDF preview opens in the browser's
 *       own PDF viewer.</li>
 *   <li>The API, the live updates and the video call's WebSocket are all on this origin.</li>
 *   <li>Other sites may not frame the app ({@code frame-ancestors 'self'}); the app frames its
 *       own printable documents.</li>
 * </ul>
 */
@Component
public class ContentSecurityPolicy {

    /** Free map tiles (no key), see the hospitals map in the app. */
    static final String MAP_TILES = "https://tile.openstreetmap.org https://*.tile.openstreetmap.org";

    private static final Pattern SCRIPT = Pattern.compile("<script\\b([^>]*)>(.*?)</script>",
            Pattern.CASE_INSENSITIVE | Pattern.DOTALL);
    private static final Pattern SRC = Pattern.compile("\\bsrc\\s*=", Pattern.CASE_INSENSITIVE);

    private final String header;

    ContentSecurityPolicy(ResourceLoader resources) throws IOException {
        Resource index = resources.getResource("classpath:/static/index.html");
        this.header = policy(index.exists() ? inlineScriptHashes(index.getContentAsString(StandardCharsets.UTF_8)) : List.of());
    }

    /** The header value. */
    public String header() {
        return header;
    }

    /** {@code 'sha256-…'} sources for each inline script in the page, in order. */
    static List<String> inlineScriptHashes(String html) {
        List<String> hashes = new ArrayList<>();
        Matcher m = SCRIPT.matcher(html);
        while (m.find()) {
            if (SRC.matcher(m.group(1)).find() || m.group(2).isEmpty()) {
                continue;
            }
            hashes.add("'sha256-" + sha256(m.group(2)) + "'");
        }
        return hashes;
    }

    static String policy(List<String> scriptHashes) {
        StringBuilder scripts = new StringBuilder("script-src 'self'");
        scriptHashes.forEach(h -> scripts.append(' ').append(h));
        return String.join("; ",
                "default-src 'self'",
                scripts.toString(),
                "style-src 'self' 'unsafe-inline'",
                "img-src 'self' data: blob: " + MAP_TILES,
                "font-src 'self' data:",
                "connect-src 'self'",
                "media-src 'self' blob:",
                "frame-src 'self' blob: data:",
                "object-src 'self' blob:",
                "worker-src 'self' blob:",
                "manifest-src 'self'",
                "base-uri 'self'",
                "form-action 'self'",
                "frame-ancestors 'self'");
    }

    private static String sha256(String text) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8));
            return Base64.getEncoder().encodeToString(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is always available", e);
        }
    }
}

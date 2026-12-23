package com.mediease.common.web;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

class ContentSecurityPolicyTest {

    @Test
    void onlyInlineScriptsAreHashed() {
        // The shape of the Angular build's index.html: a module script by file, then the
        // stylesheet loader inline.
        String html = """
                <script src="main-IXJIK6SG.js" type="module"></script><script>document.querySelectorAll('link[data-beasties-media]').forEach(function(l){l.media=l.getAttribute('data-beasties-media');l.removeAttribute('data-beasties-media')})</script>
                <SCRIPT type="text/javascript">a()</SCRIPT><script></script>""";
        assertThat(ContentSecurityPolicy.inlineScriptHashes(html)).containsExactly(
                // Checked with: printf '%s' '<script body>' | openssl dgst -sha256 -binary | base64
                "'sha256-LMY6wYoFV9I4wWzxaq1N/dTpl4iurQktw706UCHK3vM='",
                "'sha256-qVpDBgj7bpq5hMAcGp3AOc79J3Y1Z4HvySTwKrWDoy4='");
    }

    @Test
    void scriptsComeFromThisOriginOnly() {
        String policy = ContentSecurityPolicy.policy(List.of("'sha256-abc='"));
        assertThat(policy.split("; ")).contains(
                "default-src 'self'",
                "script-src 'self' 'sha256-abc='",
                "connect-src 'self'",
                "base-uri 'self'",
                "form-action 'self'",
                "frame-ancestors 'self'");
        assertThat(policy).doesNotContain("unsafe-eval").doesNotContain("script-src 'self' 'unsafe-inline'")
                .contains("img-src 'self' data: blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org");
        assertThat(ContentSecurityPolicy.policy(List.of())).contains("script-src 'self'; ");
    }
}

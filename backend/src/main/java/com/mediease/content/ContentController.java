package com.mediease.content;

import com.mediease.auth.Role;
import com.mediease.common.error.ApiException;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Public, bilingual content for the home page and help center. */
@RestController
@RequestMapping("/api/content")
class ContentController {

    private static final CacheControl CACHE = CacheControl.maxAge(Duration.ofHours(1)).cachePublic();

    private final ContentService content;

    ContentController(ContentService content) {
        this.content = content;
    }

    /** FAQs for everyone, plus those for {@code role} (patient, doctor or admin) when given. */
    @GetMapping("/faqs")
    ResponseEntity<List<Map<String, Object>>> faqs(@RequestParam(required = false) String role) {
        Role selected = role == null ? null : Role.fromValue(role)
                .orElseThrow(() -> ApiException.invalidFields(Map.of("role", "Use patient, doctor or admin.")));
        return ResponseEntity.ok().cacheControl(CACHE).body(content.faqs(selected));
    }

    @GetMapping("/tips")
    ResponseEntity<List<Map<String, Object>>> tips() {
        return ResponseEntity.ok().cacheControl(CACHE).body(content.tips());
    }

    @GetMapping("/testimonials")
    ResponseEntity<List<Map<String, Object>>> testimonials() {
        return ResponseEntity.ok().cacheControl(CACHE).body(content.testimonials());
    }
}

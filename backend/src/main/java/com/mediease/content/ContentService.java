package com.mediease.content;

import com.mediease.auth.Role;
import com.mediease.video.VideoProperties;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

/**
 * Help-center FAQs, health tips and testimonials. They are static, bilingual and shipped with the
 * backend ({@code resources/content/*.json}, exported from the prototype), so they are read once.
 *
 * <p>An FAQ's {@code aRelay} is its answer when video calls can go through a TURN relay; it replaces
 * {@code a} then, and is never sent itself.
 */
@Service
public class ContentService {

    private final List<Map<String, Object>> faqs;
    private final List<Map<String, Object>> tips;
    private final List<Map<String, Object>> testimonials;

    public ContentService(JsonMapper jsonMapper, VideoProperties video) {
        boolean relay = video.turnUrl() != null;
        this.faqs = read(jsonMapper, "content/faqs.json").stream().map(faq -> forRelay(faq, relay)).toList();
        this.tips = read(jsonMapper, "content/tips.json");
        this.testimonials = read(jsonMapper, "content/testimonials.json");
    }

    /**
     * FAQs for everyone, plus those for {@code role} when given. An FAQ without {@code roles} is for
     * everyone, as in the prototype's {@code SupportService.faqsFor}.
     */
    public List<Map<String, Object>> faqs(Role role) {
        return faqs.stream()
                .filter(faq -> !(faq.get("roles") instanceof Collection<?> roles)
                        || (role != null && roles.contains(role.value())))
                .toList();
    }

    public List<Map<String, Object>> tips() {
        return tips;
    }

    public List<Map<String, Object>> testimonials() {
        return testimonials;
    }

    private static Map<String, Object> forRelay(Map<String, Object> faq, boolean relay) {
        if (!faq.containsKey("aRelay")) {
            return faq;
        }
        Map<String, Object> copy = new LinkedHashMap<>(faq);
        Object relayAnswer = copy.remove("aRelay");
        if (relay) {
            copy.put("a", relayAnswer);
        }
        return Collections.unmodifiableMap(copy);
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> read(JsonMapper jsonMapper, String path) {
        try (InputStream in = new ClassPathResource(path).getInputStream()) {
            List<Map<String, Object>> items = jsonMapper.readValue(in, List.class);
            return List.copyOf(items);
        } catch (IOException e) {
            throw new UncheckedIOException("Could not read " + path, e);
        }
    }
}

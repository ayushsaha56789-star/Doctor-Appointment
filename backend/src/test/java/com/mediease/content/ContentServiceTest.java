package com.mediease.content;

import static org.assertj.core.api.Assertions.assertThat;

import com.mediease.video.VideoProperties;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class ContentServiceTest {

    private static Map<String, Object> videoFaq(String turnUrl) {
        VideoProperties video = new VideoProperties(null, null, List.of(), turnUrl, null, null);
        return new ContentService(JsonMapper.builder().build(), video).faqs(null).stream()
                .filter(faq -> "faq9".equals(faq.get("id")))
                .findFirst()
                .orElseThrow();
    }

    @Test
    void withoutARelayTheCallGoesStraightBetweenThem() {
        Map<String, Object> faq = videoFaq(null);
        assertThat(faq).doesNotContainKey("aRelay");
        assertThat(faq.get("a").toString()).contains("goes straight between you and the doctor").doesNotContain("relay");
    }

    @Test
    void withARelayTheAnswerSaysSo() {
        Map<String, Object> faq = videoFaq("turn:relay.example.org:3478");
        assertThat(faq).doesNotContainKey("aRelay");
        assertThat(faq.get("a").toString()).contains("through a relay server").doesNotContain("straight");
        assertThat(List.copyOf(faq.keySet())).containsExactly("id", "category", "q", "a");
    }
}

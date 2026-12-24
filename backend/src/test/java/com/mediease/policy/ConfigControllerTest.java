package com.mediease.policy;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.mediease.demo.DemoStatus;
import com.mediease.video.VideoProperties;
import java.time.Clock;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class ConfigControllerTest {

    private static ConfigController.Config config(String turnUrl) {
        DemoStatus demo = mock(DemoStatus.class);
        when(demo.current()).thenReturn(Optional.empty());
        VideoProperties video = new VideoProperties(null, null, List.of("stun:stun.example.org:19302"), turnUrl, "user", "secret");
        return new ConfigController(Clock.systemUTC(), demo, video).config().getBody();
    }

    @Test
    void aTurnRelayIsReported() {
        assertThat(config("turn:relay.example.org:3478").videoRelay()).isTrue();
    }

    @Test
    void withoutATurnRelayCallsAreDirectOnly() {
        assertThat(config(null).videoRelay()).isFalse();
        assertThat(config("   ").videoRelay()).isFalse();
    }
}

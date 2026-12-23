package com.mediease.common.error;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Arrays;
import org.junit.jupiter.api.Test;

class ErrorCodeTest {

    @Test
    void codesAreUniqueKebabCaseWithBothLanguages() {
        assertThat(Arrays.stream(ErrorCode.values()).map(ErrorCode::code).distinct().count())
                .isEqualTo(ErrorCode.values().length);
        for (ErrorCode code : ErrorCode.values()) {
            assertThat(code.code()).as(code.name()).matches("[a-z]+(-[a-z]+)*");
            assertThat(code.message().en()).as(code.name()).isNotBlank();
            assertThat(code.message().hi()).as(code.name()).isNotBlank();
            assertThat(code.status().isError()).as(code.name()).isTrue();
        }
    }

    @Test
    void theBookingWindowMessageNamesThePolicy() {
        assertThat(ErrorCode.TOO_FAR.message().en()).contains("30");
    }
}

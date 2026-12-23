package com.mediease.common.id;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashSet;
import java.util.Set;
import org.junit.jupiter.api.Test;

class IdsTest {

    private static final String CODE_CHAR = "[2-9A-HJ-NP-Z]";

    @Test
    void idsHaveThePrototypesShape() {
        assertThat(Ids.newId("a")).matches("a-[0-9a-z]{9,16}");
        // User ids must also pass the access-token check (u-[a-z0-9-]{1,37}).
        assertThat(Ids.newId("u")).matches("u-[a-z0-9-]{1,37}");
    }

    @Test
    void idsAreUnique() {
        // Most of these share a millisecond, so this tests the random part.
        Set<String> ids = new HashSet<>();
        for (int i = 0; i < 100_000; i++) {
            ids.add(Ids.newId("a"));
        }
        assertThat(ids).hasSize(100_000);
    }

    @Test
    void codesUseOnlyUnambiguousCharacters() {
        assertThat(Ids.appointmentCode()).matches("ME-" + CODE_CHAR + "{5}");
        assertThat(Ids.simulatedTxnRef()).matches("SIM-" + CODE_CHAR + "{10}");
        assertThat(Ids.ticketReference()).matches("TKT-" + CODE_CHAR + "{6}");
        assertThat(Ids.CODE_ALPHABET).doesNotContain("0", "1", "I", "O");
    }
}

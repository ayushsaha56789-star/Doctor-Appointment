package com.mediease.policy;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class PoliciesTest {

    @Test
    void withoutACouponThePlatformFeeIsAdded() {
        assertThat(Policies.price(500, null)).isEqualTo(new Policies.Price(500, 49, 0, 549, null));
        assertThat(Policies.price(500, "NOT-A-CODE")).isEqualTo(new Policies.Price(500, 49, 0, 549, null));
    }

    @Test
    void welcome50TakesFiftyOffAndIgnoresCaseAndSpaces() {
        assertThat(Policies.price(500, " welcome50 ")).isEqualTo(new Policies.Price(500, 49, 50, 499, "WELCOME50"));
    }

    @Test
    void care10IsTenPercentRoundedAndCappedAt150() {
        assertThat(Policies.price(799, "CARE10").discount()).isEqualTo(80);
        assertThat(Policies.price(2000, "CARE10").discount()).isEqualTo(150);
    }

    @Test
    void theDiscountNeverExceedsTheFee() {
        Policies.Price price = Policies.price(30, "WELCOME50");
        assertThat(price.discount()).isEqualTo(30);
        assertThat(price.total()).isEqualTo(49);
    }
}

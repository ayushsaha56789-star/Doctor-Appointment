package com.mediease.common.web;

import static org.assertj.core.api.Assertions.assertThat;

import com.mediease.common.web.SpaWebConfig.SpaResourceResolver;
import org.junit.jupiter.api.Test;

class SpaResourceResolverTest {

    @Test
    void angularRoutesFallBackToTheApp() {
        assertThat(SpaResourceResolver.isAppRoute("")).isTrue();
        assertThat(SpaResourceResolver.isAppRoute("patient/appointments")).isTrue();
        assertThat(SpaResourceResolver.isAppRoute("doctors/d1")).isTrue();
        assertThat(SpaResourceResolver.isAppRoute("apiary")).isTrue();
        assertThat(SpaResourceResolver.isAppRoute("errors")).isTrue();
    }

    @Test
    void apiToolingAndFilesDoNot() {
        assertThat(SpaResourceResolver.isAppRoute("api")).isFalse();
        assertThat(SpaResourceResolver.isAppRoute("api/doctors")).isFalse();
        assertThat(SpaResourceResolver.isAppRoute("ws/video")).isFalse();
        assertThat(SpaResourceResolver.isAppRoute("actuator/health")).isFalse();
        assertThat(SpaResourceResolver.isAppRoute("v3/api-docs")).isFalse();
        assertThat(SpaResourceResolver.isAppRoute("swagger-ui/index.html")).isFalse();
        assertThat(SpaResourceResolver.isAppRoute("error")).isFalse();
        assertThat(SpaResourceResolver.isAppRoute("main-ABC123.js")).isFalse();
        assertThat(SpaResourceResolver.isAppRoute("assets/logo.svg")).isFalse();
    }
}

package com.mediease;

import static org.assertj.core.api.Assertions.assertThat;

import com.mediease.common.web.ProxyProperties;
import com.zaxxer.hikari.HikariDataSource;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.bind.PropertySourcesPlaceholdersResolver;
import org.springframework.boot.context.properties.source.ConfigurationPropertySources;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.PropertySource;
import org.springframework.core.io.ClassPathResource;

/**
 * Settings the integration tests never see as a deployment does: they bring their own connection
 * pool, and run the test profile. A value Hikari cannot take stops the real server at start-up.
 */
class ApplicationConfigTest {

    @Test
    void theConnectionPoolTakesItsSettings() throws IOException {
        Binder binder = binder(load("application.yml"));
        try (HikariDataSource pool = binder.bindOrCreate("spring.datasource.hikari", Bindable.of(HikariDataSource.class))) {
            assertThat(pool.getMinimumIdle()).isZero();
            assertThat(pool.getMaximumPoolSize()).isEqualTo(5);
            assertThat(pool.getIdleTimeout()).isEqualTo(60_000);
            assertThat(pool.getMaxLifetime()).isEqualTo(600_000);
            assertThat(pool.getConnectionTimeout()).isEqualTo(20_000);
        }
    }

    @Test
    void onlyProductionCountsAProxyInFront() throws IOException {
        List<PropertySource<?>> base = load("application.yml");
        assertThat(binder(base).bind("server.forward-headers-strategy", String.class).get()).isEqualTo("none");
        assertThat(binder(base).bind("mediease.proxy", ProxyProperties.class).get().hops()).isZero();

        List<PropertySource<?>> prod = new ArrayList<>(load("application-prod.yml"));
        prod.addAll(base);
        assertThat(binder(prod).bind("mediease.proxy", ProxyProperties.class).get().hops()).isEqualTo(1);
    }

    private static List<PropertySource<?>> load(String name) throws IOException {
        return new YamlPropertySourceLoader().load(name, new ClassPathResource(name));
    }

    private static Binder binder(List<PropertySource<?>> sources) {
        return new Binder(ConfigurationPropertySources.from(sources), new PropertySourcesPlaceholdersResolver(sources));
    }
}

package com.mediease;

import static org.assertj.core.api.Assertions.assertThat;

import com.zaxxer.hikari.HikariDataSource;
import java.io.IOException;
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
 * Settings that the integration tests never bind, because they bring their own connection pool. A
 * value Hikari cannot take stops the real server at start-up, in every profile.
 */
class ApplicationConfigTest {

    @Test
    void theConnectionPoolTakesItsSettings() throws IOException {
        List<PropertySource<?>> yaml = new YamlPropertySourceLoader()
                .load("application.yml", new ClassPathResource("application.yml"));
        Binder binder = new Binder(ConfigurationPropertySources.from(yaml), new PropertySourcesPlaceholdersResolver(yaml));
        try (HikariDataSource pool = binder.bindOrCreate("spring.datasource.hikari", Bindable.of(HikariDataSource.class))) {
            assertThat(pool.getMinimumIdle()).isZero();
            assertThat(pool.getMaximumPoolSize()).isEqualTo(5);
            assertThat(pool.getIdleTimeout()).isEqualTo(60_000);
            assertThat(pool.getMaxLifetime()).isEqualTo(600_000);
            assertThat(pool.getConnectionTimeout()).isEqualTo(20_000);
        }
    }
}

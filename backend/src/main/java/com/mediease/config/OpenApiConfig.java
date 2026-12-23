package com.mediease.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** API docs at {@code /swagger-ui.html} (off in the prod profile). */
@Configuration(proxyBeanMethods = false)
class OpenApiConfig {

    @Bean
    OpenAPI mediEaseOpenApi() {
        return new OpenAPI()
                .info(new Info().title("MediEase API").version("v1")
                        .description("Doctor discovery and appointments. Payments are simulated: no real payment "
                                + "gateway is connected. Sample doctors, patients and history are DEMO DATA."))
                .components(new Components().addSecuritySchemes("bearer",
                        new SecurityScheme().type(SecurityScheme.Type.HTTP).scheme("bearer").bearerFormat("JWT")));
    }
}

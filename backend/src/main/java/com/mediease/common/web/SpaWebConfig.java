package com.mediease.common.web;

import java.io.IOException;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.Resource;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

/**
 * Serves the built Angular app from {@code classpath:/static/} when it is packaged with the
 * backend (one origin for the app and the API). A path that is not a file and has no extension,
 * such as {@code /patient/appointments}, gets {@code index.html} so the Angular router can handle
 * it. API, actuator and docs paths never fall back: an unknown one is a JSON 404.
 * Without a packaged app (local development) every non-file path is a 404.
 */
@Configuration(proxyBeanMethods = false)
class SpaWebConfig implements WebMvcConfigurer {

    private static final String[] NO_FALLBACK = {"api/", "ws/", "actuator/", "v3/", "swagger-ui", "error/"};

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler("/**")
                .addResourceLocations("classpath:/static/")
                .resourceChain(true)
                .addResolver(new SpaResourceResolver());
    }

    static final class SpaResourceResolver extends PathResourceResolver {

        /** The file itself when it exists (with the parent's location checks), else index.html for app routes. */
        @Override
        protected Resource getResource(String resourcePath, Resource location) throws IOException {
            Resource requested = super.getResource(resourcePath, location);
            if (requested != null || !isAppRoute(resourcePath)) {
                return requested;
            }
            return super.getResource("index.html", location);
        }

        /** An Angular route: not an API or tooling path, and no file extension in the last segment. */
        static boolean isAppRoute(String path) {
            for (String prefix : NO_FALLBACK) {
                if ((path + "/").startsWith(prefix)) {
                    return false;
                }
            }
            String last = path.substring(path.lastIndexOf('/') + 1);
            return !last.contains(".");
        }
    }
}

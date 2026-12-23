package com.mediease.common.web;

import java.io.IOException;
import java.time.Duration;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

/**
 * Serves the built Angular app from {@code classpath:/static/} when it is packaged with the
 * backend (one origin for the app and the API). A path that is not a file and has no extension,
 * such as {@code /patient/appointments}, gets {@code index.html} so the Angular router can handle
 * it. API, actuator and docs paths never fall back: an unknown one is a JSON 404.
 * Without a packaged app (local development) every non-file path is a 404.
 * <p>Caching: the build names its scripts, styles and {@code media/} files after their content
 * ({@code main-IXJIK6SG.js}), so a browser may keep them for a year. Everything else, above all
 * {@code index.html}, is checked with the server on each visit, so a new deployment shows at once.
 */
@Configuration(proxyBeanMethods = false)
class SpaWebConfig implements WebMvcConfigurer {

    private static final String[] NO_FALLBACK = {"api/", "ws/", "actuator/", "v3/", "swagger-ui", "error/"};
    private static final String APP = "classpath:/static/";

    /** A top-level build output named after its content, such as {@code chunk-1iNs7z2f.js}. */
    static final String HASHED_FILE = "/{file:[A-Za-z0-9._-]+-[A-Za-z0-9_-]{8}\\.(?:js|css)}";

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        CacheControl forever = CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable();
        registry.addResourceHandler(HASHED_FILE)
                .addResourceLocations(APP)
                .setCacheControl(forever)
                .resourceChain(true);
        // Fonts and images the styles refer to; every name there carries its content hash.
        registry.addResourceHandler("/media/**")
                .addResourceLocations(APP + "media/")
                .setCacheControl(forever)
                .resourceChain(true);
        registry.addResourceHandler("/**")
                .addResourceLocations(APP)
                .setCacheControl(CacheControl.noCache())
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

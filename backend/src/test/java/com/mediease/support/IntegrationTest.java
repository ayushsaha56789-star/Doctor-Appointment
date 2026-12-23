package com.mediease.support;

import com.mediease.EmbeddedPostgresConfiguration;
import java.time.Duration;
import java.time.Instant;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Base for API tests: the whole application, security included, on an embedded PostgreSQL
 * migrated by Flyway and loaded with DEMO DATA. All subclasses share one context and database, so
 * a test that changes data creates its own rows instead of assuming an empty database. Requests
 * go through MockMvc; the web server also runs, on a random port, for the WebSocket tests.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(EmbeddedPostgresConfiguration.class)
public abstract class IntegrationTest {

    @Autowired
    protected MockMvc mvc;

    @Autowired
    protected JdbcClient jdbc;

    @Autowired
    private JwtEncoder jwtEncoder;

    /** An access token like the ones sign-in issues (phase B2), for a user id and role. */
    protected String token(String userId, String role) {
        return token(userId, role, Duration.ofMinutes(15));
    }

    /** An access token that runs out after {@code lifetime}. */
    protected String token(String userId, String role, Duration lifetime) {
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer("mediease")
                .subject(userId)
                .issuedAt(now)
                .expiresAt(now.plus(lifetime))
                .claim("role", role)
                .build();
        JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
        return jwtEncoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
    }

    protected static String bearer(String token) {
        return "Bearer " + token;
    }
}

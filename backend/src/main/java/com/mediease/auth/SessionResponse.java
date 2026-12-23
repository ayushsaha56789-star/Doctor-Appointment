package com.mediease.auth;

import java.time.Instant;

/**
 * The answer to a sign-in, registration or refresh. The refresh token is not here: it travels
 * only in the httpOnly cookie.
 *
 * @param accessToken send as {@code Authorization: Bearer <accessToken>} on API calls
 * @param expiresIn   seconds until the access token expires; refresh shortly before
 * @param remember    whether this sign-in survives closing the browser
 */
public record SessionResponse(String accessToken, String tokenType, long expiresIn, Instant expiresAt,
                              boolean remember, AccountView user) {
}

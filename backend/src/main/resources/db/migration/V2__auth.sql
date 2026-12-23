-- Version 2: refresh tokens for the sign-in cookie.
--
-- A sign-in starts a family of tokens. Each refresh swaps the presented token for a new one in the
-- same family (rotation). A rotated token presented again after a short grace period means it was
-- copied, so the whole family is revoked and that device must sign in again.
-- Only a SHA-256 hash of each token is stored, never the token itself.

create table refresh_tokens (
    id          varchar(40) primary key,
    user_id     varchar(40) not null references users (id) on delete cascade,
    family_id   varchar(40) not null,
    token_hash  char(64)    not null unique,
    -- "Keep me signed in": the cookie outlives the browser session.
    remember    boolean     not null,
    created_at  timestamptz not null,
    expires_at  timestamptz not null,
    -- Set when this token was swapped for its successor (replaced_by).
    used_at     timestamptz,
    replaced_by varchar(40),
    revoked_at  timestamptz,
    check (expires_at > created_at)
);
create index ix_refresh_tokens_user on refresh_tokens (user_id);
create index ix_refresh_tokens_family on refresh_tokens (family_id);

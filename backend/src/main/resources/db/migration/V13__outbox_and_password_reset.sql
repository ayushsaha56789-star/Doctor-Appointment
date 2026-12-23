-- Version 13: the email outbox and password-reset links (phase B8). V12 belongs to phase B7.
--
-- MediEase sends no email. The outbox keeps each email the server would have sent, so the flow
-- can be checked; one-time links in it are masked, so reading the outbox cannot take over an
-- account.

create table email_outbox (
    id         varchar(40)  primary key,
    -- Null for an email to an address without an account.
    user_id    varchar(40)  references users (id) on delete cascade,
    to_address varchar(254) not null,
    -- What the email is about, e.g. password-reset or password-changed.
    kind       varchar(40)  not null,
    subject    varchar(200) not null,
    body       text         not null,
    created_at timestamptz  not null
);
create index ix_email_outbox_created on email_outbox (created_at desc);
create index ix_email_outbox_user on email_outbox (user_id);

-- A reset link works once and for a short time. Only a SHA-256 hash of its token is stored.
-- Asking for a new link, or using one, ends the account's other links (used_at is set).
create table password_reset_tokens (
    id         varchar(40) primary key,
    user_id    varchar(40) not null references users (id) on delete cascade,
    token_hash char(64)    not null unique,
    created_at timestamptz not null,
    expires_at timestamptz not null,
    used_at    timestamptz,
    check (expires_at > created_at)
);
create index ix_password_reset_tokens_user on password_reset_tokens (user_id, created_at desc);

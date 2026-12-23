-- Version 16: a new password ends the access tokens issued before it.
--
-- Every access token carries the account's token version (the "tv" claim), and each request is
-- checked against the version stored here. Changing or resetting the password adds one, so the
-- tokens and live streams of earlier sign-ins are refused with 401 signed-out at once instead of
-- running on until they expire. Tokens issued before this version have no claim and count as 0.

alter table users add column token_version integer not null default 0;
alter table users add constraint ck_users_token_version check (token_version >= 0);

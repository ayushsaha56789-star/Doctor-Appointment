-- Version 15: an Idempotency-Key retries one booking only.
--
-- Each booking made with a key stores a SHA-256 hash of the request it came with. A later request
-- with the same key and the same details gets the booking already made; one with the same key and
-- other details is refused (422 key-reused) instead of quietly answering with the first booking.
-- Bookings made before this version have no hash and replay as before.

alter table appointments add column booking_request_hash char(64);
alter table appointments add constraint ck_appointments_booking_request_hash
    check (booking_request_hash is null or booking_key is not null);

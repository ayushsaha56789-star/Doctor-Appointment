-- Version 11: safe retries when booking.
--
-- A client can send an Idempotency-Key header with a booking. When the same patient sends the
-- same key again (for example after a timeout), they get the booking that was already made instead
-- of a second one. Keys are only unique per patient.

alter table appointments add column booking_key varchar(64);
create unique index ux_appointments_booking_key on appointments (patient_id, booking_key) where (booking_key is not null);

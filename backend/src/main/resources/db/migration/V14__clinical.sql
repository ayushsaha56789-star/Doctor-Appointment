-- B7: clinical. Indexes for a doctor's prescriptions and for follow-up bookings.

create index ix_prescriptions_doctor on prescriptions (doctor_id, date desc);
create index ix_appointments_follow_up_of on appointments (follow_up_of) where follow_up_of is not null;

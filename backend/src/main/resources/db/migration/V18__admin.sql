-- B10 admin: indexes for the admin lists, and an append-only activity log.

create index ix_users_created on users (created_at desc);
create index ix_patients_created on patients (created_at desc);
create index ix_doctors_status_joined on doctors (status, joined_at);
create index ix_appointments_date on appointments (date desc, time desc);
create index ix_payments_created on payments (created_at);
create index ix_reviews_status_date on reviews (status, date desc);
create index ix_support_tickets_status on support_tickets (status, created_at desc);

-- The activity log is the audit trail: rows are added, never changed or removed. The API has no
-- way to edit it, and the database refuses to as well, whoever asks.
create function activity_log_append_only() returns trigger
    language plpgsql as
$$
begin
    raise exception 'activity_log is append-only: % is not allowed', tg_op
        using errcode = 'insufficient_privilege';
end;
$$;

create trigger tr_activity_log_no_update_delete
    before update or delete on activity_log
    for each row execute function activity_log_append_only();

create trigger tr_activity_log_no_truncate
    before truncate on activity_log
    for each statement execute function activity_log_append_only();

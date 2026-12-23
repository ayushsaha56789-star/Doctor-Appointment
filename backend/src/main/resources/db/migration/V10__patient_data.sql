-- Version 10 (phase B6): stored record files, the record access log, and removable family members.

-- The content of a record's attached file. medical_records keeps the name, size and type shown in lists;
-- this table holds the bytes. Files live in the database so they survive redeploys on hosts whose disk
-- is wiped (Render's free plan). Records from the DEMO DATA have file metadata but no row here.
create table record_files (
    record_id  varchar(40) primary key references medical_records (id) on delete cascade,
    content    bytea       not null,
    -- Hex SHA-256 of content, to check the bytes read back are the bytes stored.
    sha256     char(64)    not null,
    created_at timestamptz not null
);

-- Who other than the patient opened a record or its file (a doctor it is shared with).
-- The patient can read this list. Rows are only ever added.
create table record_access (
    id        varchar(40) primary key,
    record_id varchar(40) not null references medical_records (id) on delete cascade,
    user_id   varchar(40) not null references users (id),
    action    varchar(10) not null check (action in ('viewed', 'downloaded')),
    at        timestamptz not null
);
create index ix_record_access_record on record_access (record_id, at desc);

-- Removing a family member hides them from the account. Their appointments, records, reminders and
-- medicines stay, as in the prototype, so the row is kept and marked instead of deleted.
alter table family_members add column removed_at timestamptz;

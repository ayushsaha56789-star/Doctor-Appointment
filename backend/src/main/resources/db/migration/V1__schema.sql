-- MediEase schema, version 1: the data model of the Angular prototype (src/app/models), made relational.
--
-- Conventions
--   * Ids are short strings. Rows loaded from the DEMO DATA keep the prototype's ids (d1, u-p1, a12...);
--     rows created through the API get server-generated ids with the same prefixes.
--   * DATE and TIME columns hold wall-clock values in the hospital's time zone (hospitals.time_zone).
--     Instants are timestamptz (stored in UTC).
--   * Bilingual text is jsonb {"en": ..., "hi": ...}. Short lists of labels are text[].
--   * Tables that the API updates have a version column for optimistic locking.
--   * Payments are simulated: payments.simulated must be true.

-- Lets one exclusion constraint compare a doctor id (=) and a time range (&&).
create extension if not exists btree_gist;

create table app_meta (
    key        varchar(40) primary key,
    value      jsonb       not null,
    updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------------------------
-- Accounts

create table users (
    id            varchar(40)  primary key,
    role          varchar(10)  not null check (role in ('patient', 'doctor', 'admin')),
    name          varchar(80)  not null,
    email         varchar(254) not null,
    phone         varchar(20),
    password_hash varchar(100) not null,
    status        varchar(10)  not null default 'active' check (status in ('active', 'suspended')),
    onboarded     boolean      not null default false,
    created_at    timestamptz  not null,
    last_login_at timestamptz,
    version       bigint       not null default 0
);
create unique index ux_users_email on users (lower(email));

create table patients (
    id                  varchar(40)  primary key,
    user_id             varchar(40)  not null unique references users (id),
    name                varchar(80)  not null,
    gender              varchar(6)   check (gender in ('male', 'female', 'other')),
    dob                 date,
    phone               varchar(20),
    email               varchar(254),
    city                varchar(60),
    address             varchar(200),
    blood_group         varchar(3)   check (blood_group in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
    height_cm           numeric(5, 1) check (height_cm between 50 and 250),
    weight_kg           numeric(5, 1) check (weight_kg between 2 and 300),
    allergies           text[]       not null default '{}',
    conditions          text[]       not null default '{}',
    current_medications text[]       not null default '{}',
    emergency_contact   jsonb,
    insurance           jsonb,
    status              varchar(10)  not null default 'active' check (status in ('active', 'inactive')),
    created_at          timestamptz  not null,
    version             bigint       not null default 0
);

create table family_members (
    id          varchar(40) primary key,
    owner_id    varchar(40) not null references patients (id),
    name        varchar(80) not null,
    relation    varchar(12) not null check (relation in ('spouse', 'child', 'parent', 'sibling', 'grandparent', 'other')),
    gender      varchar(6)  check (gender in ('male', 'female', 'other')),
    dob         date,
    phone       varchar(20),
    blood_group varchar(3)  check (blood_group in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
    allergies   text[]      not null default '{}',
    conditions  text[]      not null default '{}',
    created_at  timestamptz not null,
    version     bigint      not null default 0
);
create index ix_family_members_owner on family_members (owner_id);

-- ----------------------------------------------------------------------------------------------
-- Catalogue

create table specializations (
    id              varchar(40) primary key,
    name            jsonb       not null,
    specialist      jsonb       not null,
    description     jsonb       not null,
    icon            varchar(40) not null,
    tone            varchar(10) not null,
    common_concerns jsonb       not null default '[]',
    active          boolean     not null default true,
    sort_order      integer     not null default 0,
    version         bigint      not null default 0
);

create table hospitals (
    id              varchar(40)  primary key,
    name            varchar(120) not null,
    kind            varchar(20)  not null check (kind in ('multi-specialty', 'clinic', 'diagnostic', 'maternity', 'eye-care', 'dental')),
    address         varchar(200) not null,
    area            varchar(80),
    city            varchar(60)  not null,
    state           varchar(60),
    pincode         varchar(10),
    lat             double precision not null,
    lng             double precision not null,
    phone           varchar(20),
    emergency       boolean      not null default false,
    open24x7        boolean      not null default false,
    timings         varchar(120),
    beds            integer,
    rating          numeric(2, 1) not null default 0,
    review_count    integer      not null default 0,
    specializations text[]       not null default '{}',
    facilities      text[]       not null default '{}',
    established     smallint,
    description     jsonb,
    -- Every seeded hospital is in India. Slots, cut-offs and refunds are computed in this zone.
    time_zone       varchar(40)  not null default 'Asia/Kolkata',
    sort_order      integer      not null default 0
);

create table doctors (
    id                     varchar(40)  primary key,
    user_id                varchar(40)  not null unique references users (id),
    name                   varchar(80)  not null,
    gender                 varchar(6)   not null check (gender in ('male', 'female', 'other')),
    specialization_id      varchar(40)  not null references specializations (id),
    sub_specialty          varchar(120),
    qualifications         text[]       not null default '{}',
    registration_no        varchar(40),
    experience_years       smallint     not null default 0 check (experience_years >= 0),
    languages              text[]       not null default '{}',
    hospital_id            varchar(40)  not null references hospitals (id),
    fee                    integer      not null check (fee >= 0),
    video_fee              integer      check (video_fee >= 0),
    modes                  text[]       not null check (cardinality(modes) >= 1 and modes <@ array ['in-person', 'video']),
    rating                 numeric(2, 1) not null default 0 check (rating between 0 and 5),
    review_count           integer      not null default 0,
    patients_served        integer      not null default 0,
    bio                    jsonb        not null,
    expertise              text[]       not null default '{}',
    services               text[]       not null default '{}',
    education              jsonb        not null default '[]',
    experience             jsonb        not null default '[]',
    awards                 text[]       not null default '{}',
    -- WeeklySchedule: {"mon": [{"start": "09:00", "end": "13:00"}], ...}
    schedule               jsonb        not null,
    slot_minutes           smallint     not null check (slot_minutes in (15, 20, 30)),
    blocked_dates          date[]       not null default '{}',
    instant_booking        boolean      not null default false,
    accepting_new_patients boolean      not null default true,
    status                 varchar(10)  not null check (status in ('active', 'pending', 'inactive')),
    joined_at              date         not null,
    portrait               jsonb        not null,
    featured               boolean      not null default false,
    sort_order             integer      not null default 0,
    version                bigint       not null default 0
);
create index ix_doctors_specialization on doctors (specialization_id);
create index ix_doctors_hospital on doctors (hospital_id);

-- ----------------------------------------------------------------------------------------------
-- Appointments and simulated payments

create table appointments (
    id                      varchar(40)  primary key,
    -- Booking reference shown to patients, e.g. ME-7K2Q9.
    code                    varchar(12)  not null unique,
    patient_id              varchar(40)  not null references patients (id),
    member_id               varchar(40)  references family_members (id),
    -- Name at booking time (the patient's or the family member's).
    patient_name            varchar(80)  not null,
    doctor_id               varchar(40)  not null references doctors (id),
    hospital_id             varchar(40)  not null references hospitals (id),
    date                    date         not null,
    time                    time(0)      not null,
    duration_min            smallint     not null check (duration_min in (15, 20, 30)),
    -- date + time in the hospital's zone, and starts_at + duration. Set by the application.
    starts_at               timestamptz  not null,
    ends_at                 timestamptz  not null,
    mode                    varchar(10)  not null check (mode in ('in-person', 'video')),
    status                  varchar(10)  not null check (status in ('pending', 'confirmed', 'completed', 'cancelled', 'rejected', 'no-show')),
    reason                  varchar(300) not null,
    symptoms                text[]       not null default '{}',
    notes                   varchar(1000),
    shared_record_ids       text[]       not null default '{}',
    fee                     integer      not null check (fee >= 0),
    platform_fee            integer      not null check (platform_fee >= 0),
    discount                integer      not null default 0 check (discount >= 0),
    coupon                  varchar(20),
    total                   integer      not null check (total >= 0),
    payment_status          varchar(10)  not null check (payment_status in ('paid', 'pending', 'refunded', 'pay-later')),
    reschedule_count        smallint     not null default 0,
    cancel_reason           varchar(300),
    cancelled_by            varchar(10)  check (cancelled_by in ('patient', 'doctor', 'admin', 'system')),
    reject_reason           varchar(300),
    follow_up_date          date,
    follow_up_of            varchar(40)  references appointments (id),
    reminder_minutes_before integer      check (reminder_minutes_before >= 0),
    created_at              timestamptz  not null,
    updated_at              timestamptz  not null,
    version                 bigint       not null default 0,
    constraint ck_appointments_range check (ends_at > starts_at),
    -- A doctor can never hold two overlapping pending or confirmed appointments, even when two
    -- requests race past the service checks or the slot length changes.
    constraint ex_appointments_doctor_slot exclude using gist (
        doctor_id with =,
        tstzrange(starts_at, ends_at, '[)') with &&
    ) where (status in ('pending', 'confirmed'))
);
create index ix_appointments_patient on appointments (patient_id, date);
create index ix_appointments_doctor on appointments (doctor_id, date);

-- The appointment's timeline (AppointmentEvent in the prototype). Rows are only ever added.
create table appointment_events (
    id             bigint generated always as identity primary key,
    appointment_id varchar(40)  not null references appointments (id),
    at             timestamptz  not null,
    type           varchar(12)  not null check (type in ('booked', 'confirmed', 'rescheduled', 'cancelled', 'rejected', 'completed',
                                                         'no-show', 'payment', 'refund', 'reminder', 'prescription')),
    actor          varchar(10)  not null check (actor in ('patient', 'doctor', 'admin', 'system')),
    note           varchar(300)
);
create index ix_appointment_events_appointment on appointment_events (appointment_id, at);

create table payments (
    id             varchar(40) primary key,
    appointment_id varchar(40) not null references appointments (id),
    patient_id     varchar(40) not null references patients (id),
    doctor_id      varchar(40) not null references doctors (id),
    fee            integer     not null check (fee >= 0),
    platform_fee   integer     not null check (platform_fee >= 0),
    discount       integer     not null default 0 check (discount >= 0),
    coupon         varchar(20),
    amount         integer     not null check (amount >= 0),
    method         varchar(10) not null check (method in ('upi', 'card', 'netbanking', 'wallet', 'pay-later')),
    method_label   varchar(60),
    status         varchar(10) not null check (status in ('success', 'failed', 'pending', 'refunded')),
    -- Reference for a simulated payment, e.g. SIM-4F8K2M9Q.
    txn_ref        varchar(20) not null unique,
    created_at     timestamptz not null,
    refunded_at    timestamptz,
    refund_amount  integer     check (refund_amount >= 0),
    -- No real payment gateway is connected. Every row is a simulation.
    simulated      boolean     not null default true check (simulated),
    version        bigint      not null default 0
);
-- At most one payment that is not a failed attempt per appointment.
create unique index ux_payments_appointment on payments (appointment_id) where (status <> 'failed');
create index ix_payments_patient on payments (patient_id);

-- ----------------------------------------------------------------------------------------------
-- Clinical

create table prescriptions (
    id             varchar(40)  primary key,
    appointment_id varchar(40)  not null unique references appointments (id),
    doctor_id      varchar(40)  not null references doctors (id),
    patient_id     varchar(40)  not null references patients (id),
    member_id      varchar(40)  references family_members (id),
    patient_name   varchar(80)  not null,
    date           date         not null,
    diagnosis      varchar(300) not null,
    -- PrescribedMedicine[]: name, dosage, frequency (1-0-1), timing, durationDays
    medicines      jsonb        not null default '[]',
    advice         text[]       not null default '{}',
    tests          text[]       not null default '{}',
    follow_up_date date,
    notes          varchar(1000),
    version        bigint       not null default 0
);
create index ix_prescriptions_patient on prescriptions (patient_id);

create table consultation_notes (
    id              varchar(40)   primary key,
    appointment_id  varchar(40)   not null unique references appointments (id),
    doctor_id       varchar(40)   not null references doctors (id),
    patient_id      varchar(40)   not null references patients (id),
    chief_complaint varchar(300),
    observations    varchar(2000),
    -- Vitals: bp, pulse, tempF, spo2, weightKg
    vitals          jsonb,
    plan            varchar(2000),
    -- Visible to the doctor only. Never returned to patients.
    private_note    varchar(500),
    created_at      timestamptz   not null,
    version         bigint        not null default 0
);

create table medical_records (
    id             varchar(40)  primary key,
    patient_id     varchar(40)  not null references patients (id),
    member_id      varchar(40)  references family_members (id),
    title          varchar(120) not null,
    type           varchar(20)  not null check (type in ('prescription', 'lab-report', 'imaging', 'discharge-summary', 'vaccination', 'insurance', 'other')),
    date           date         not null,
    doctor_name    varchar(80),
    facility       varchar(120),
    tags           text[]       not null default '{}',
    notes          varchar(500),
    -- Metadata of the attached file. The file content is not stored in this version.
    file_name      varchar(255),
    file_size      bigint       check (file_size >= 0),
    file_mime      varchar(100),
    -- LabValue[]: label, value, unit, range, flag
    lab_values     jsonb,
    source         varchar(10)  not null check (source in ('uploaded', 'generated')),
    appointment_id varchar(40)  references appointments (id),
    created_at     timestamptz  not null,
    version        bigint       not null default 0
);
create index ix_medical_records_patient on medical_records (patient_id);

-- Doctors a record is shared with (MedicalRecord.sharedWithDoctorIds).
create table record_shares (
    record_id varchar(40) not null references medical_records (id) on delete cascade,
    doctor_id varchar(40) not null references doctors (id),
    primary key (record_id, doctor_id)
);
create index ix_record_shares_doctor on record_shares (doctor_id);

-- ----------------------------------------------------------------------------------------------
-- Reviews

create table reviews (
    id             varchar(40)   primary key,
    doctor_id      varchar(40)   not null references doctors (id),
    patient_id     varchar(40)   not null references patients (id),
    -- Shortened at write time, e.g. "Rohan M."
    patient_name   varchar(40)   not null,
    appointment_id varchar(40)   unique references appointments (id),
    rating         smallint      not null check (rating between 1 and 5),
    title          varchar(80),
    comment        varchar(1000) not null,
    tags           text[]        not null default '{}',
    date           date          not null,
    status         varchar(10)   not null check (status in ('published', 'pending', 'hidden', 'flagged')),
    helpful_count  integer       not null default 0 check (helpful_count >= 0),
    verified       boolean       not null default false,
    reply_text     varchar(1000),
    reply_date     date,
    version        bigint        not null default 0
);
create index ix_reviews_doctor on reviews (doctor_id, status);

-- ----------------------------------------------------------------------------------------------
-- Notifications, reminders and medicines

create table notifications (
    id         varchar(40)  primary key,
    user_id    varchar(40)  not null references users (id),
    type       varchar(14)  not null check (type in ('appointment', 'request', 'reminder', 'medicine', 'payment', 'prescription',
                                                     'record', 'review', 'account', 'system')),
    title      jsonb        not null,
    body       jsonb        not null,
    created_at timestamptz  not null,
    read       boolean      not null default false,
    link       varchar(200),
    priority   varchar(6)   not null default 'normal' check (priority in ('normal', 'high'))
);
create index ix_notifications_user on notifications (user_id, created_at desc);

create table reminders (
    id             varchar(40)  primary key,
    patient_id     varchar(40)  not null references patients (id),
    member_id      varchar(40)  references family_members (id),
    appointment_id varchar(40)  references appointments (id),
    type           varchar(12)  not null check (type in ('checkup', 'test', 'vaccination', 'follow-up', 'appointment', 'custom')),
    title          varchar(120) not null,
    date           date         not null,
    time           time(0),
    notes          varchar(500),
    repeat         varchar(8)   not null default 'none' check (repeat in ('none', 'weekly', 'monthly', 'yearly')),
    done           boolean      not null default false,
    created_at     timestamptz  not null,
    version        bigint       not null default 0
);
create index ix_reminders_patient on reminders (patient_id, date);

create table medicine_schedules (
    id              varchar(40)  primary key,
    patient_id      varchar(40)  not null references patients (id),
    member_id       varchar(40)  references family_members (id),
    prescription_id varchar(40)  references prescriptions (id),
    medicine        varchar(120) not null,
    dosage          varchar(60),
    timing          varchar(12)  not null check (timing in ('before-food', 'after-food', 'with-food', 'bedtime', 'any')),
    -- Dose times as HH:mm, e.g. {08:00,21:00}
    times           text[]       not null check (cardinality(times) >= 1),
    -- Day keys (sun..sat); empty means every day.
    days            text[]       not null default '{}' check (days <@ array ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']),
    start_date      date         not null,
    end_date        date,
    instructions    varchar(300),
    active          boolean      not null default true,
    created_at      timestamptz  not null,
    version         bigint       not null default 0,
    constraint ck_medicine_dates check (end_date is null or end_date >= start_date)
);
create index ix_medicine_schedules_patient on medicine_schedules (patient_id);

create table dose_logs (
    medicine_id varchar(40) not null references medicine_schedules (id) on delete cascade,
    date        date        not null,
    time        varchar(5)  not null check (time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
    status      varchar(7)  not null check (status in ('taken', 'skipped')),
    at          timestamptz not null,
    primary key (medicine_id, date, time)
);

-- ----------------------------------------------------------------------------------------------
-- Admin and support

create table activity_log (
    id         varchar(40)  primary key,
    at         timestamptz  not null,
    -- A user id, or "system". Not a foreign key: the log outlives what it describes.
    actor_id   varchar(40)  not null,
    actor_name varchar(80)  not null,
    actor_role varchar(10)  not null check (actor_role in ('patient', 'doctor', 'admin', 'system')),
    action     varchar(60)  not null,
    target     varchar(200),
    details    varchar(500),
    level      varchar(10)  not null default 'info' check (level in ('info', 'warning', 'critical'))
);
create index ix_activity_log_at on activity_log (at desc);

create table support_tickets (
    id         varchar(40)   primary key,
    reference  varchar(20)   not null unique,
    user_id    varchar(40)   references users (id),
    name       varchar(80)   not null,
    email      varchar(254)  not null,
    category   varchar(10)   not null check (category in ('booking', 'payment', 'account', 'technical', 'feedback', 'other')),
    subject    varchar(120)  not null,
    message    varchar(1000) not null,
    status     varchar(12)   not null default 'open' check (status in ('open', 'in-progress', 'resolved')),
    created_at timestamptz   not null,
    updated_at timestamptz   not null,
    version    bigint        not null default 0
);

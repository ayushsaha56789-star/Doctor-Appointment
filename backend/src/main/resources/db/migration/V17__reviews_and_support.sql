-- Phase B9: reviews and support tickets.

-- One "helpful" vote per account and review. The number shown is reviews.helpful_count, which
-- goes up by one for each row added here.
create table review_votes (
    review_id  varchar(40) not null references reviews (id) on delete cascade,
    user_id    varchar(40) not null references users (id),
    created_at timestamptz not null,
    primary key (review_id, user_id)
);
create index ix_review_votes_user on review_votes (user_id);

-- A patient's own reviews, and the ticket lists and per-sender limits.
create index ix_reviews_patient on reviews (patient_id);
create index ix_support_tickets_user on support_tickets (user_id, created_at);
create index ix_support_tickets_email on support_tickets (email, created_at);

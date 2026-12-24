-- B10: whether suspending a doctor's account is what took their profile off the public site.
-- Reactivating the account brings back only those profiles, never one an admin had deactivated.
alter table doctors add column active_before_suspension boolean not null default false;

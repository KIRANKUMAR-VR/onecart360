-- The UPI ID check used {2,256}; Postgres regexes allow at most 255
-- repetitions, so saving any UPI ID failed. UPI handles are short anyway.
alter table public.stores drop constraint stores_upi_fmt;
alter table public.stores add constraint stores_upi_fmt
  check (upi_id is null or upi_id ~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z0-9.-]{2,64}$');

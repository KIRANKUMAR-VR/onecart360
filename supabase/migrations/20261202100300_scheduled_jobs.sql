-- Daily jobs (times in UTC; 19:00 UTC = 00:30 IST).
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule('onecart-recurring-items', '0 19 * * *', $$select public.run_recurring_rules((now() at time zone 'Asia/Kolkata')::date)$$);
select cron.schedule('onecart-purge-deleted',   '30 19 * * *', $$select public.purge_deleted()$$);

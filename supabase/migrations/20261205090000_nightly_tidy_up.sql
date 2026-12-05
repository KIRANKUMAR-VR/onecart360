-- Nightly tidy-up (agreed 4-5 Dec 2026) and the foreign-key indexes the
-- Supabase performance advisor listed.
--
-- 1. Store requests past their 3 days are closed for real (today they only
--    look expired in the app), so store dashboards and reports stay right.
-- 2. Activity history older than 18 months is deleted. India's DPDP Rules
--    ask for at least a year of processing logs; 18 months leaves a margin.
-- 3. Invite links finished (used, cancelled or expired) more than 90 days
--    ago are deleted; nobody can use them any more.

create or replace function public.nightly_tidy_up()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  closed_orders int;
  old_activity int;
  old_invites int;
begin
  update public.store_orders
     set status = 'closed', closed_at = now(), close_reason = 'Expired: no decision within 3 days'
   where status in ('sent', 'quoted') and expires_at < now();
  get diagnostics closed_orders = row_count;

  delete from public.activity_log where created_at < now() - interval '18 months';
  get diagnostics old_activity = row_count;

  delete from public.home_invites
   where greatest(coalesce(used_at, '-infinity'), coalesce(cancelled_at, '-infinity'), expires_at)
         < now() - interval '90 days'
     and (used_at is not null or cancelled_at is not null or expires_at < now());
  get diagnostics old_invites = row_count;

  return jsonb_build_object('closed_orders', closed_orders, 'old_activity', old_activity, 'old_invites', old_invites);
end;
$$;

revoke execute on function public.nightly_tidy_up() from public, anon, authenticated;

-- 01:45 IST, after the regular-items run (00:30) and the purge (01:00).
select cron.schedule('onecart-tidy-up', '15 20 * * *', 'select public.nightly_tidy_up()');

create index if not exists activity_log_created_at on public.activity_log (created_at);
create index if not exists activity_log_user on public.activity_log (user_id);
create index if not exists app_features_updated_by on public.app_features (updated_by);
create index if not exists cart_items_added_by on public.cart_items (added_by);
create index if not exists cart_items_product on public.cart_items (product_id);
create index if not exists home_invites_created_by on public.home_invites (created_by);
create index if not exists home_stores_added_by on public.home_stores (added_by);
create index if not exists inventory_items_created_by on public.inventory_items (created_by);
create index if not exists inventory_items_updated_by on public.inventory_items (updated_by);
create index if not exists purchases_entered_by on public.purchases (entered_by);
create index if not exists recurring_rules_created_by on public.recurring_rules (created_by);
create index if not exists stores_reviewed_by on public.stores (reviewed_by);

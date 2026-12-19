-- Admin overview (19 Dec 2026): the numbers on Admin › Overview.
-- Supabase keeps no history of sign-ins, so from now on we record:
--   login_events: one row each time someone signs in (a new session);
--   app_visits:   one row per person per day they open the app.
-- Only admins can read them; nobody sees another person's rows.

create table public.login_events (
  id       bigint generated always as identity primary key,
  user_id  uuid not null references auth.users (id) on delete cascade,
  at       timestamptz not null default now()
);
create index login_events_at_idx on public.login_events (at);
alter table public.login_events enable row level security;

create table public.app_visits (
  user_id  uuid not null references auth.users (id) on delete cascade,
  day      date not null default (now() at time zone 'Asia/Kolkata')::date,
  primary key (user_id, day)
);
create index app_visits_day_idx on public.app_visits (day);
alter table public.app_visits enable row level security;
-- No policies: written only by the functions below, read only through admin_overview().

create or replace function public.note_login()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.login_events (user_id) values (new.user_id);
  return new;
exception when others then
  return new; -- never block a sign-in because of the count
end;
$$;
create trigger on_auth_session_created
  after insert on auth.sessions
  for each row execute function public.note_login();

create or replace function public.note_visit()
returns void language sql security definer set search_path = '' as $$
  insert into public.app_visits (user_id) select auth.uid() where auth.uid() is not null
  on conflict do nothing
$$;

create or replace function public.admin_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
  month_start timestamptz := date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
  need int := public.setting_int('suggest_min_homes', 10, 2, 1000);
  result jsonb;
begin
  if not public.is_app_admin() then raise exception 'Admins only' using errcode = '42501'; end if;

  select jsonb_build_object(
    'users', jsonb_build_object(
      'total', (select count(*) from auth.users u where not exists (select 1 from public.profiles p where p.id = u.id and p.deleted_at is not null)),
      'store_owners', (select count(distinct owner_id) from public.stores),
      'new_today', (select count(*) from auth.users where (created_at at time zone 'Asia/Kolkata')::date = today),
      'new_7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
      'new_30d', (select count(*) from auth.users where created_at > now() - interval '30 days'),
      'deleting', (select count(*) from public.profiles where deleted_at is not null)
    ),
    'logins', jsonb_build_object(
      'today', (select count(*) from public.login_events where (at at time zone 'Asia/Kolkata')::date = today),
      'd7', (select count(*) from public.login_events where at > now() - interval '7 days'),
      'd30', (select count(*) from public.login_events where at > now() - interval '30 days'),
      'all', (select count(*) from public.login_events),
      'since', (select min(at) from public.login_events),
      'last_seen_7d', (select count(*) from auth.users where last_sign_in_at > now() - interval '7 days')
    ),
    'active', jsonb_build_object(
      'today', (select count(*) from public.app_visits where day = today),
      'd7', (select count(distinct user_id) from public.app_visits where day > today - 7),
      'd30', (select count(distinct user_id) from public.app_visits where day > today - 30),
      'since', (select min(day) from public.app_visits)
    ),
    'homes', jsonb_build_object(
      'total', (select count(*) from public.homes where deleted_at is null),
      'new_7d', (select count(*) from public.homes where deleted_at is null and created_at > now() - interval '7 days'),
      'deleted', (select count(*) from public.homes where deleted_at is not null),
      'members', (select count(*) from public.home_members m join public.homes h on h.id = m.home_id where h.deleted_at is null and m.status = 'active'),
      'invited', (select count(*) from public.home_members m join public.homes h on h.id = m.home_id where h.deleted_at is null and m.status = 'invited'),
      'active_7d', (select count(distinct home_id) from public.activity_log where created_at > now() - interval '7 days'),
      'suggest_yes', (select count(*) from public.homes where deleted_at is null and suggest_products is true),
      'suggest_no', (select count(*) from public.homes where deleted_at is null and suggest_products is false)
    ),
    'items', jsonb_build_object(
      'total', (select count(*) from public.inventory_items i join public.homes h on h.id = i.home_id where h.deleted_at is null),
      'own', (select count(*) from public.inventory_items i join public.homes h on h.id = i.home_id where h.deleted_at is null and i.product_id is null),
      'in_cart', (select count(*) from public.cart_items c join public.homes h on h.id = c.home_id where h.deleted_at is null),
      'brand_choices', (select count(distinct item_id) from public.item_brand_choices)
    ),
    'shopping', jsonb_build_object(
      'purchases_month', (select count(*) from public.purchases where created_at >= month_start),
      'spent_month', (select coalesce(sum(total), 0) from public.purchases where created_at >= month_start),
      'scans_month', (select count(*) from public.bill_scans where created_at >= month_start)
    ),
    'stores', jsonb_build_object(
      'approved', (select count(*) from public.stores where status = 'approved'),
      'pending', (select count(*) from public.stores where status = 'pending'),
      'leads_new', (select count(*) from public.store_leads where status = 'new'),
      'requests_7d', (select count(*) from public.store_orders where sent_at > now() - interval '7 days'),
      'approved_30d', (select count(*) from public.store_orders where accepted_at > now() - interval '30 days'),
      'completed_30d', (select count(*) from public.store_orders where status = 'completed' and received_at > now() - interval '30 days'),
      'payments_to_check', (select count(*) from public.store_orders where payment_flagged_at is not null and payment_confirmed_at is null and payment_flag_closed_at is null)
    ),
    'products', jsonb_build_object(
      'active', (select count(*) from public.products where is_active),
      'brands', (select count(*) from public.brands where status = 'approved'),
      'brands_pending', (select count(*) from public.brands where status = 'pending'),
      'suggest_ready', (select count(*) from public.product_suggestions s where s.status = 'new_product' and public.suggestion_home_count(s.name_key) >= need),
      'suggest_review', (select count(*) from public.product_suggestions where status in ('unsure', 'match'))
    ),
    'daily', (
      select jsonb_agg(jsonb_build_object(
        'day', d,
        'signups', (select count(*) from auth.users where (created_at at time zone 'Asia/Kolkata')::date = d),
        'logins', (select count(*) from public.login_events where (at at time zone 'Asia/Kolkata')::date = d),
        'active', (select count(*) from public.app_visits where day = d)
      ) order by d)
      from generate_series(today - 13, today, interval '1 day') g(d0), lateral (select d0::date as d) x
    )
  ) into result;
  return result;
end;
$$;

revoke execute on function public.note_login() from public, anon, authenticated;
revoke execute on function public.note_visit(), public.admin_overview() from public, anon;
grant execute on function public.note_visit(), public.admin_overview() to authenticated;

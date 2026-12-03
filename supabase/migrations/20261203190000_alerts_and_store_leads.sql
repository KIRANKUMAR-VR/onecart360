-- Phone alerts for store orders (web push) and store leads.

-- One row per phone/browser that turned on alerts. Only order events are sent.
create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;

create policy "push: own rows read" on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));
create policy "push: own rows add" on public.push_subscriptions for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "push: own rows remove" on public.push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));

-- Shops families would like on OneCart360, and shops the team adds to call.
create table public.store_leads (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (length(trim(name)) between 2 and 80),
  phone        text check (phone is null or length(phone) <= 20),
  area         text check (area is null or length(area) <= 120),
  pincode      text check (pincode is null or pincode ~ '^[0-9]{6}$'),
  note         text check (note is null or length(note) <= 300),
  home_id      uuid references public.homes(id) on delete set null,
  suggested_by uuid references auth.users(id) on delete set null,
  source       text not null default 'family' check (source in ('family', 'team')),
  status       text not null default 'new' check (status in ('new', 'contacted', 'joined', 'not_interested')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index store_leads_status on public.store_leads (status, created_at desc);
create index store_leads_suggested_by on public.store_leads (suggested_by);
create index store_leads_home on public.store_leads (home_id);
create trigger store_leads_updated_at before update on public.store_leads
  for each row execute function public.set_updated_at();
alter table public.store_leads enable row level security;

-- Families add suggestions for their own home and see what they suggested;
-- the OneCart360 team sees and works all leads.
create policy "store leads: family suggests" on public.store_leads for insert to authenticated
  with check (
    (source = 'family' and suggested_by = (select auth.uid()) and status = 'new'
       and (home_id is null or public.is_home_member(home_id)))
    or public.is_app_admin()
  );
create policy "store leads: own or admin reads" on public.store_leads for select to authenticated
  using (suggested_by = (select auth.uid()) or public.is_app_admin());
create policy "store leads: admin updates" on public.store_leads for update to authenticated
  using (public.is_app_admin()) with check (public.is_app_admin());
create policy "store leads: admin deletes" on public.store_leads for delete to authenticated
  using (public.is_app_admin());

-- Cover the foreign keys the advisor flagged on the store-order tables.
create index if not exists store_orders_sent_by on public.store_orders (sent_by);
create index if not exists store_orders_accepted_by on public.store_orders (accepted_by);
create index if not exists store_order_lines_item on public.store_order_lines (item_id);

-- A phone that turns alerts on belongs to whoever is signed in on it now.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if p_endpoint is null or p_endpoint !~ '^https://' or length(p_endpoint) > 1000 then
    raise exception 'Invalid subscription' using errcode = '22023';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values ((select auth.uid()), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
     set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
         user_agent = excluded.user_agent, created_at = now();
end;
$$;
revoke execute on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

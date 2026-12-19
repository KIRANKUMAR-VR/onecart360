-- Payment reminders (19 Dec 2026, revisit later).
-- When a family marks an order paid and the store hasn't confirmed it, the
-- store gets a phone reminder every 30 minutes, up to 6 times. After that the
-- order is flagged for admin, who can confirm the payment or close the flag.
-- Both numbers are admin settings (app_settings).

create extension if not exists pg_net with schema extensions;

alter table public.store_orders
  add column payment_reminders smallint not null default 0,
  add column payment_reminded_at timestamptz,
  add column payment_flagged_at timestamptz,
  add column payment_flag_closed_at timestamptz;

insert into public.app_settings (key, value) values
  ('payment_reminder_minutes', '30'::jsonb),
  ('payment_reminder_max', '6'::jsonb)
on conflict (key) do nothing;

-- Orders already waiting more than a day go straight to admin, with no burst of reminders.
update public.store_orders
   set payment_flagged_at = now()
 where paid_at is not null and payment_confirmed_at is null
   and status in ('accepted', 'completed')
   and paid_at < now() - interval '24 hours';

create index store_orders_payment_waiting_idx on public.store_orders (paid_at)
  where paid_at is not null and payment_confirmed_at is null and payment_flagged_at is null;

-- Called by the app's reminder job (service role only). Flags orders whose
-- reminders are used up, then claims the orders due a reminder now and counts it.
create or replace function public.claim_payment_reminders()
returns table (order_id uuid, owner_id uuid, total numeric, method text, reminder int, max_reminders int)
language plpgsql security definer set search_path = '' as $$
declare
  v_gap interval;
  v_max int;
begin
  if coalesce((select auth.role()), '') <> 'service_role' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select make_interval(mins => greatest(5, coalesce((value #>> '{}')::int, 30))) into v_gap
    from public.app_settings where key = 'payment_reminder_minutes';
  select greatest(0, coalesce((value #>> '{}')::int, 6)) into v_max
    from public.app_settings where key = 'payment_reminder_max';
  v_gap := coalesce(v_gap, interval '30 minutes');
  v_max := coalesce(v_max, 6);

  update public.store_orders
     set payment_flagged_at = now()
   where paid_at is not null and payment_confirmed_at is null and payment_flagged_at is null
     and status in ('accepted', 'completed')
     and payment_reminders >= v_max
     and coalesce(payment_reminded_at, paid_at) <= now() - v_gap + interval '1 minute';

  return query
  with due as (
    select o.id
      from public.store_orders o
     where o.paid_at is not null and o.payment_confirmed_at is null and o.payment_flagged_at is null
       and o.status in ('accepted', 'completed')
       and o.payment_reminders < v_max
       and coalesce(o.payment_reminded_at, o.paid_at) <= now() - v_gap + interval '1 minute'
     for update skip locked
  )
  update public.store_orders o
     set payment_reminders = o.payment_reminders + 1, payment_reminded_at = now()
    from due, public.stores s
   where o.id = due.id and s.id = o.store_id
  returning o.id, s.owner_id, coalesce(o.items_total, 0) + coalesce(o.delivery_charge, 0),
            o.paid_method, o.payment_reminders::int, v_max;
end;
$$;

create or replace function public.admin_list_payment_flags()
returns table (
  order_id uuid, store_name text, store_phone text, total numeric, method text,
  paid_at timestamptz, reminders int, flagged_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_app_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  return query
    select o.id, s.name, s.phone, coalesce(o.items_total, 0) + coalesce(o.delivery_charge, 0),
           o.paid_method, o.paid_at, o.payment_reminders::int, o.payment_flagged_at
      from public.store_orders o
      join public.stores s on s.id = o.store_id
     where o.payment_flagged_at is not null and o.payment_confirmed_at is null
       and o.payment_flag_closed_at is null
     order by o.payment_flagged_at desc;
end;
$$;

-- confirm: admin records the payment as received. close: admin clears the flag
-- without confirming (for example, a test order).
create or replace function public.admin_resolve_payment(p_order_id uuid, p_action text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_app_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if p_action = 'confirm' then
    update public.store_orders set payment_confirmed_at = coalesce(payment_confirmed_at, now())
     where id = p_order_id and paid_at is not null;
  elsif p_action = 'close' then
    update public.store_orders set payment_flag_closed_at = now() where id = p_order_id;
  else
    raise exception 'Choose confirm or close' using errcode = '22023';
  end if;
  if not found then raise exception 'Order not found' using errcode = 'P0002'; end if;
end;
$$;

revoke execute on function public.claim_payment_reminders() from public, anon, authenticated;
grant execute on function public.claim_payment_reminders() to service_role;
revoke execute on function public.admin_list_payment_flags(), public.admin_resolve_payment(uuid, text) from public, anon;
grant execute on function public.admin_list_payment_flags(), public.admin_resolve_payment(uuid, text) to authenticated;

-- Every 5 minutes the database asks the app to send any reminders that are due.
-- The app decides nothing on its own: claim_payment_reminders() says what is due.
select cron.schedule(
  'payment-reminders',
  '*/5 * * * *',
  $job$select net.http_post(
    url := 'https://www.onecart360.com/api/payment-reminders',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{}'::jsonb
  )$job$
);

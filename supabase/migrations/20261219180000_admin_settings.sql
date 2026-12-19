-- Admin settings (19 Dec 2026): numbers that were fixed in code become admin
-- settings in app_settings, edited on Admin › Settings. Each rule reads its
-- setting through setting_int(), which falls back to the old number and keeps
-- the value inside a safe range, so a bad value can't break the app.

insert into public.app_settings (key, value) values
  ('store_max_per_send', '3'::jsonb),
  ('store_request_days', '3'::jsonb),
  ('store_max_delivery_km', '25'::jsonb),
  ('bill_scans_per_month', '30'::jsonb),
  ('item_photos_max', '5'::jsonb),
  ('invite_emails_per_hour', '5'::jsonb),
  ('activity_keep_months', '18'::jsonb)
on conflict (key) do nothing;

create or replace function public.setting_int(p_key text, p_default int, p_min int, p_max int)
returns int language sql stable security definer set search_path = '' as $$
  select least(p_max, greatest(p_min, coalesce(
    (select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::numeric::int end
       from public.app_settings where key = p_key),
    p_default)))
$$;
revoke execute on function public.setting_int(text, int, int, int) from public, anon;
grant execute on function public.setting_int(text, int, int, int) to authenticated, service_role;

-- Store requests: how many stores, and how many days they stay open.
alter table public.store_orders
  alter column expires_at set default now() + make_interval(days => public.setting_int('store_request_days', 3, 1, 14));

create or replace function public.send_cart_to_stores(p_home_id uuid, p_store_ids uuid[], p_cart_item_ids uuid[] default null::uuid[])
returns uuid language plpgsql security definer set search_path = '' as $function$
declare
  b uuid := gen_random_uuid();
  sid uuid;
  oid uuid;
  st public.stores%rowtype;
  n int;
  names text[] := '{}';
  max_stores int := public.setting_int('store_max_per_send', 3, 1, 5);
begin
  if not public.can_place_orders(p_home_id) then
    raise exception 'Only the home owner and members who can place orders can send the cart to a store' using errcode = '42501';
  end if;
  if p_store_ids is null or cardinality(p_store_ids) = 0 then
    raise exception 'Choose at least one store' using errcode = '22023';
  end if;
  if cardinality(p_store_ids) > max_stores then
    raise exception 'Choose up to % stores', max_stores using errcode = '22023';
  end if;
  select count(*) into n from public.cart_items
   where home_id = p_home_id and (p_cart_item_ids is null or id = any (p_cart_item_ids));
  if n = 0 then
    raise exception 'The cart is empty' using errcode = '22023';
  end if;

  foreach sid in array (select array_agg(distinct x) from unnest(p_store_ids) x) loop
    select * into st from public.stores where id = sid;
    if st.id is null or st.status <> 'approved' then
      raise exception 'A chosen store is not available on OneCart360' using errcode = 'P0002';
    end if;
    if not st.accepting_orders then
      raise exception '% is closed today', st.name using errcode = 'P0001';
    end if;
    update public.store_orders
       set status = 'closed', closed_at = now(), close_reason = 'Replaced by a newer request'
     where home_id = p_home_id and store_id = sid and status in ('sent', 'quoted');

    insert into public.store_orders (batch_id, home_id, store_id, sent_by)
    values (b, p_home_id, sid, (select auth.uid()))
    returning id into oid;

    insert into public.store_order_lines (order_id, position, item_id, name, quantity, unit)
    select oid, row_number() over (order by c.created_at), c.item_id,
           coalesce(i.name || coalesce(' · ' || i.variant, ''), c.name), c.quantity, c.unit
      from public.cart_items c
      left join public.inventory_items i on i.id = c.item_id
     where c.home_id = p_home_id and (p_cart_item_ids is null or c.id = any (p_cart_item_ids));

    names := names || st.name;
  end loop;

  perform public.log_activity(p_home_id, 'order_sent', null,
    jsonb_build_object('stores', to_jsonb(names), 'lines', n));
  return b;
end;
$function$;

-- Store delivery distance: the hard ceiling stays at 50 km; the admin setting sets the real limit.
alter table public.stores drop constraint if exists stores_delivery_km;
alter table public.stores add constraint stores_delivery_km check (delivery_km > 0 and delivery_km <= 50);

create or replace function public.check_store_delivery_km()
returns trigger language plpgsql security definer set search_path = '' as $$
declare lim int := public.setting_int('store_max_delivery_km', 25, 1, 50);
begin
  if new.delivery_km > lim and (tg_op = 'INSERT' or new.delivery_km is distinct from old.delivery_km) then
    raise exception 'Delivery distance should be between 1 and % km.', lim using errcode = '22023';
  end if;
  return new;
end;
$$;
drop trigger if exists stores_check_delivery_km on public.stores;
create trigger stores_check_delivery_km before insert or update of delivery_km on public.stores
  for each row execute function public.check_store_delivery_km();

-- Bill scans per home per month.
create or replace function public.start_bill_scan(p_home_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $function$
declare
  monthly_limit int := public.setting_int('bill_scans_per_month', 30, 0, 300);
  used int;
  sid uuid;
begin
  if not public.is_home_member(p_home_id) then
    raise exception 'Home not found' using errcode = 'P0002';
  end if;
  select count(*) into used from public.bill_scans
   where home_id = p_home_id
     and created_at >= (date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata');
  if used >= monthly_limit then
    raise exception 'This home has used all % bill scans for this month. You can still add items by hand.', monthly_limit
      using errcode = 'P0001', hint = 'scan_limit';
  end if;
  insert into public.bill_scans (home_id, user_id) values (p_home_id, (select auth.uid()))
  returning id into sid;
  return sid;
end;
$function$;

create or replace function public.bill_scans_left(p_home_id uuid)
returns integer language sql stable security definer set search_path = '' as $function$
  select case when public.is_home_member(p_home_id) then greatest(0, public.setting_int('bill_scans_per_month', 30, 0, 300) - (
    select count(*)::int from public.bill_scans
     where home_id = p_home_id
       and created_at >= (date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')))
  end;
$function$;

-- Custom photos per item.
create or replace function public.limit_item_photos()
returns trigger language plpgsql security definer set search_path = '' as $function$
declare lim int := public.setting_int('item_photos_max', 5, 1, 10);
begin
  perform 1 from public.inventory_items where id = new.item_id for update;
  if (select count(*) from public.item_photos where item_id = new.item_id) >= lim then
    raise exception 'An item can have up to % photos.', lim using errcode = 'P0001';
  end if;
  return new;
end;
$function$;

-- Nightly tidy-up: how long the activity log is kept.
create or replace function public.nightly_tidy_up()
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  closed_orders int;
  old_activity int;
  old_invites int;
begin
  update public.store_orders
     set status = 'closed', closed_at = now(), close_reason = 'Expired: the family did not decide in time'
   where status in ('sent', 'quoted') and expires_at < now();
  get diagnostics closed_orders = row_count;

  delete from public.activity_log
   where created_at < now() - make_interval(months => public.setting_int('activity_keep_months', 18, 3, 60));
  get diagnostics old_activity = row_count;

  delete from public.home_invites
   where greatest(coalesce(used_at, '-infinity'), coalesce(cancelled_at, '-infinity'), expires_at)
         < now() - interval '90 days'
     and (used_at is not null or cancelled_at is not null or expires_at < now());
  get diagnostics old_invites = row_count;

  return jsonb_build_object('closed_orders', closed_orders, 'old_activity', old_activity, 'old_invites', old_invites);
end;
$function$;

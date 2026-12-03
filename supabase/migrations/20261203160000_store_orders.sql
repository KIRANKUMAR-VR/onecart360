-- Phase 6b: families send their cart to approved stores; stores reply per
-- item; the family approves one reply. Decisions (3 Dec 2026):
-- - only approved stores; up to 3 stores per request;
-- - the store sees items only until the family approves its reply, then the
--   delivery address and the sender's name and phone;
-- - a request is a snapshot of the cart and stays open for 3 days;
-- - approving one store's reply closes the other stores' requests.
-- Delivery, "Received" and payment follow in 6c.

-- The earlier shared-cart-by-link idea is replaced by store orders.
drop function if exists public.get_shared_cart(uuid);
drop table if exists public.cart_shares;

-- Shops can say they are closed today.
alter table public.stores add column accepting_orders boolean not null default true;

create table public.store_orders (
  id              uuid primary key default gen_random_uuid(),
  batch_id        uuid not null,                       -- one request sent to several stores
  home_id         uuid not null references public.homes(id) on delete cascade,
  store_id        uuid not null references public.stores(id) on delete cascade,
  status          text not null default 'sent'
                  check (status in ('sent', 'quoted', 'accepted', 'store_declined', 'cancelled', 'closed')),
  sent_by         uuid references auth.users(id) on delete set null,
  sent_at         timestamptz not null default now(),
  expires_at      timestamptz not null default now() + interval '3 days',
  quoted_at       timestamptz,
  items_total     numeric(10, 2),
  delivery_charge numeric(10, 2),
  delivery_eta    text,
  store_note      text,
  accepted_by     uuid references auth.users(id) on delete set null,
  accepted_at     timestamptz,
  closed_at       timestamptz,
  close_reason    text,
  updated_at      timestamptz not null default now()
);
create index store_orders_home on public.store_orders (home_id, sent_at desc);
create index store_orders_store on public.store_orders (store_id, status, sent_at desc);
create index store_orders_batch on public.store_orders (batch_id);

create table public.store_order_lines (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references public.store_orders(id) on delete cascade,
  position    int not null,
  item_id     uuid references public.inventory_items(id) on delete set null,
  name        text not null,
  quantity    numeric(12, 3) not null check (quantity > 0),
  unit        public.unit_type not null,
  -- the store's reply
  available   boolean,
  offer_qty   numeric(12, 3) check (offer_qty is null or offer_qty > 0),
  price       numeric(10, 2) check (price is null or price >= 0)   -- for the whole line
);
create index store_order_lines_order on public.store_order_lines (order_id, position);

create trigger store_orders_updated_at before update on public.store_orders
  for each row execute function public.set_updated_at();

alter table public.store_orders enable row level security;
alter table public.store_order_lines enable row level security;

-- Is the signed-in person the owner of this store?
create or replace function public.is_store_owner(s uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.stores where id = s and owner_id = (select auth.uid()));
$$;

-- Reads only; every change goes through the functions below.
create policy "store orders: home or store reads" on public.store_orders for select to authenticated
  using (public.is_home_member(home_id) or public.is_store_owner(store_id));
create policy "store order lines: home or store reads" on public.store_order_lines for select to authenticated
  using (exists (select 1 from public.store_orders o
                  where o.id = order_id and (public.is_home_member(o.home_id) or public.is_store_owner(o.store_id))));

-- ---------------------------------------------------------------------------
-- Family: send the cart (or some lines of it) to up to 3 stores
-- ---------------------------------------------------------------------------
create or replace function public.send_cart_to_stores(
  p_home_id  uuid,
  p_store_ids uuid[],
  p_cart_item_ids uuid[] default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  b uuid := gen_random_uuid();
  sid uuid;
  oid uuid;
  st public.stores%rowtype;
  n int;
  names text[] := '{}';
begin
  if not public.can_place_orders(p_home_id) then
    raise exception 'Only the home owner and members who can place orders can send the cart to a store' using errcode = '42501';
  end if;
  if p_store_ids is null or cardinality(p_store_ids) = 0 then
    raise exception 'Choose at least one store' using errcode = '22023';
  end if;
  if cardinality(p_store_ids) > 3 then
    raise exception 'Choose up to 3 stores' using errcode = '22023';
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
    -- A new request to the same store replaces one still waiting.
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
$$;

-- ---------------------------------------------------------------------------
-- Store: reply with what is available and the prices (can be changed until
-- the family approves)
-- p_lines: [{"line_id": uuid, "available": bool, "quantity": n|null, "price": n|null}]
-- ---------------------------------------------------------------------------
create or replace function public.store_reply(
  p_order_id uuid,
  p_lines jsonb,
  p_delivery_charge numeric default 0,
  p_eta text default null,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.store_orders%rowtype;
  l jsonb;
  ln public.store_order_lines%rowtype;
  avail boolean;
  total numeric := 0;
  any_available boolean := false;
begin
  select * into o from public.store_orders where id = p_order_id for update;
  if o.id is null or not public.is_store_owner(o.store_id) then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.stores where id = o.store_id and status = 'approved') then
    raise exception 'Your store is not approved right now' using errcode = '42501';
  end if;
  if o.status not in ('sent', 'quoted') then
    raise exception 'This request is no longer open' using errcode = 'P0001';
  end if;
  if o.expires_at < now() then
    raise exception 'This request has expired' using errcode = 'P0001';
  end if;
  if p_delivery_charge is not null and p_delivery_charge < 0 then
    raise exception 'Delivery charge cannot be negative' using errcode = '22023';
  end if;

  for l in select * from jsonb_array_elements(p_lines) loop
    select * into ln from public.store_order_lines
     where id = (l ->> 'line_id')::uuid and order_id = o.id;
    if ln.id is null then
      raise exception 'Unknown item in the reply' using errcode = '22023';
    end if;
    avail := coalesce((l ->> 'available')::boolean, false);
    if avail and (l ->> 'price') is null then
      raise exception 'Enter a price for %', ln.name using errcode = '22023';
    end if;
    update public.store_order_lines
       set available = avail,
           offer_qty = case when avail then coalesce((l ->> 'quantity')::numeric, ln.quantity) end,
           price     = case when avail then (l ->> 'price')::numeric end
     where id = ln.id;
    if avail then
      any_available := true;
      total := total + (l ->> 'price')::numeric;
    end if;
  end loop;

  if exists (select 1 from public.store_order_lines where order_id = o.id and available is null) then
    raise exception 'Tick available or not available for every item' using errcode = '22023';
  end if;
  if not any_available then
    raise exception 'Nothing is available — use “Can''t serve this order” instead' using errcode = '22023';
  end if;

  update public.store_orders
     set status = 'quoted', quoted_at = now(),
         items_total = total, delivery_charge = coalesce(p_delivery_charge, 0),
         delivery_eta = nullif(trim(p_eta), ''), store_note = nullif(trim(p_note), '')
   where id = o.id;
end;
$$;

create or replace function public.store_decline(p_order_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.store_orders%rowtype;
begin
  select * into o from public.store_orders where id = p_order_id for update;
  if o.id is null or not public.is_store_owner(o.store_id) then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  if o.status not in ('sent', 'quoted') then
    raise exception 'This request is no longer open' using errcode = 'P0001';
  end if;
  update public.store_orders
     set status = 'store_declined', closed_at = now(), close_reason = coalesce(nullif(trim(p_reason), ''), 'The store can''t serve this order')
   where id = o.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Family: approve one reply (closes the other stores' requests), or cancel
-- ---------------------------------------------------------------------------
create or replace function public.accept_store_reply(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.store_orders%rowtype;
  sname text;
begin
  select * into o from public.store_orders where id = p_order_id for update;
  if o.id is null or not public.is_home_member(o.home_id) then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  if not public.can_place_orders(o.home_id) then
    raise exception 'Only the home owner and members who can place orders can approve' using errcode = '42501';
  end if;
  if o.status <> 'quoted' then
    raise exception 'This reply can''t be approved any more' using errcode = 'P0001';
  end if;
  if o.expires_at < now() then
    raise exception 'This request has expired — send the cart again' using errcode = 'P0001';
  end if;

  update public.store_orders
     set status = 'accepted', accepted_by = (select auth.uid()), accepted_at = now()
   where id = o.id;
  update public.store_orders
     set status = 'closed', closed_at = now(), close_reason = 'The family chose another store'
   where batch_id = o.batch_id and id <> o.id and status in ('sent', 'quoted');

  select name into sname from public.stores where id = o.store_id;
  perform public.log_activity(o.home_id, 'order_accepted', null,
    jsonb_build_object('store', sname, 'total', coalesce(o.items_total, 0) + coalesce(o.delivery_charge, 0)));
end;
$$;

create or replace function public.cancel_store_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.store_orders%rowtype;
begin
  select * into o from public.store_orders where id = p_order_id for update;
  if o.id is null or not public.is_home_member(o.home_id) then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  if not public.can_place_orders(o.home_id) then
    raise exception 'Only the home owner and members who can place orders can cancel' using errcode = '42501';
  end if;
  if o.status not in ('sent', 'quoted', 'accepted') then
    raise exception 'This order is already closed' using errcode = 'P0001';
  end if;
  update public.store_orders
     set status = 'cancelled', closed_at = now(), close_reason = 'Cancelled by the family'
   where id = o.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Store: delivery details, only after the family approved the reply
-- ---------------------------------------------------------------------------
create or replace function public.store_order_delivery(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'contact_name', coalesce(p.full_name, 'Customer'),
           'contact_phone', p.mobile,
           'address', h.address,
           'pincode', h.pincode,
           'lat', h.lat,
           'lng', h.lng)
    from public.store_orders o
    join public.homes h on h.id = o.home_id
    left join public.profiles p on p.id = coalesce(o.accepted_by, o.sent_by)
   where o.id = p_order_id
     and o.status = 'accepted'
     and public.is_store_owner(o.store_id);
$$;

-- ---------------------------------------------------------------------------
-- Stores near a home: also say whether each is open today
-- ---------------------------------------------------------------------------
drop function if exists public.stores_near(uuid);
create function public.stores_near(p_home_id uuid)
returns table (
  id uuid, name text, address text, pincode text, phone text, open_hours text,
  delivery_km numeric, distance_km numeric, saved boolean, accepting_orders boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with h as (
    select id, pincode, lat, lng from public.homes
     where id = p_home_id and public.is_home_member(p_home_id)
  ),
  d as (
    select s.*,
           case when h.lat is not null and s.lat is not null then
             round((6371 * 2 * asin(sqrt(
               power(sin(radians(s.lat - h.lat) / 2), 2) +
               cos(radians(h.lat)) * cos(radians(s.lat)) * power(sin(radians(s.lng - h.lng) / 2), 2)
             )))::numeric, 1)
           end as dist,
           h.pincode as home_pincode
      from public.stores s cross join h
     where s.status = 'approved'
  )
  select d.id, d.name, d.address, d.pincode, d.phone, d.open_hours, d.delivery_km, d.dist,
         exists (select 1 from public.home_stores hs where hs.home_id = p_home_id and hs.store_id = d.id),
         d.accepting_orders
    from d
   where (d.dist is not null and d.dist <= d.delivery_km)
      or (d.dist is null and d.pincode is not null and d.pincode = d.home_pincode)
      or exists (select 1 from public.home_stores hs where hs.home_id = p_home_id and hs.store_id = d.id)
   order by d.dist nulls last, d.name;
$$;

-- Live updates for both sides.
alter publication supabase_realtime add table public.store_orders;

revoke execute on function public.is_store_owner(uuid) from public, anon;
revoke execute on function public.send_cart_to_stores(uuid, uuid[], uuid[]) from public, anon;
revoke execute on function public.store_reply(uuid, jsonb, numeric, text, text) from public, anon;
revoke execute on function public.store_decline(uuid, text) from public, anon;
revoke execute on function public.accept_store_reply(uuid) from public, anon;
revoke execute on function public.cancel_store_order(uuid) from public, anon;
revoke execute on function public.store_order_delivery(uuid) from public, anon;
revoke execute on function public.stores_near(uuid) from public, anon;
grant execute on function public.is_store_owner(uuid) to authenticated;
grant execute on function public.send_cart_to_stores(uuid, uuid[], uuid[]) to authenticated;
grant execute on function public.store_reply(uuid, jsonb, numeric, text, text) to authenticated;
grant execute on function public.store_decline(uuid, text) to authenticated;
grant execute on function public.accept_store_reply(uuid) to authenticated;
grant execute on function public.cancel_store_order(uuid) to authenticated;
grant execute on function public.store_order_delivery(uuid) to authenticated;
grant execute on function public.stores_near(uuid) to authenticated;

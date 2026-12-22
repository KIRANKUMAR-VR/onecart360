-- Cart QR codes (Dec 2026).
-- In the shop, a family shows a QR code (and a 6-digit backup code) for its cart. The shop
-- scans it in the store app and the cart opens as a normal store order: the shop adds prices,
-- the family approves in the app and pays the shop directly. A code works once, for 15
-- minutes. Only approved stores can open one; the store sees the family's name, phone and
-- address only after the family approves, as with a sent cart.

create table public.cart_share_codes (
  id            uuid primary key default gen_random_uuid(),
  home_id       uuid not null references public.homes(id) on delete cascade,
  token         text not null unique,                 -- in the QR link
  code          text not null check (code ~ '^[0-9]{6}$'), -- typed by hand
  created_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null default now() + interval '15 minutes',
  used_at       timestamptz,
  store_id      uuid references public.stores(id) on delete set null,
  order_id      uuid references public.store_orders(id) on delete set null
);
create index cart_share_codes_home_idx on public.cart_share_codes (home_id, created_at desc);
create index cart_share_codes_code_idx on public.cart_share_codes (code) where used_at is null;
alter table public.cart_share_codes enable row level security;
-- No policies: everything goes through the functions below.

-- Wrong codes typed by a store, to stop guessing.
create table public.cart_share_misses (
  store_id  uuid not null references public.stores(id) on delete cascade,
  at        timestamptz not null default now()
);
create index cart_share_misses_idx on public.cart_share_misses (store_id, at desc);
alter table public.cart_share_misses enable row level security;

-- Family: make a code for the home's cart. Any earlier live code for the home stops working.
create or replace function public.create_cart_share(p_home_id uuid)
returns table (id uuid, token text, code text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  c text;
  t text := encode(extensions.gen_random_bytes(18), 'hex');
  tries int := 0;
begin
  if not public.can_place_orders(p_home_id) then
    raise exception 'Only the home owner and members who can place orders can share the cart with a store' using errcode = '42501';
  end if;
  if not exists (select 1 from public.cart_items ci where ci.home_id = p_home_id) then
    raise exception 'The cart is empty' using errcode = '22023';
  end if;

  update public.cart_share_codes s set expires_at = now()
   where s.home_id = p_home_id and s.used_at is null and s.expires_at > now();

  loop
    c := lpad((floor(random() * 1000000))::int::text, 6, '0');
    exit when not exists (select 1 from public.cart_share_codes s
                           where s.code = c and s.used_at is null and s.expires_at > now());
    tries := tries + 1;
    if tries > 20 then raise exception 'Please try again' using errcode = 'P0001'; end if;
  end loop;

  return query
    insert into public.cart_share_codes as s (home_id, token, code, created_by)
    values (p_home_id, t, c, (select auth.uid()))
    returning s.id, s.token, s.code, s.expires_at;
end;
$$;

-- Family: is the code still waiting, used by a store, or expired?
create or replace function public.cart_share_state(p_id uuid)
returns table (state text, store_name text, order_id uuid)
language plpgsql stable security definer set search_path = '' as $$
declare s public.cart_share_codes%rowtype;
begin
  select * into s from public.cart_share_codes where id = p_id;
  if s.id is null or not public.is_home_member(s.home_id) then
    raise exception 'Code not found' using errcode = 'P0002';
  end if;
  return query select
    case when s.used_at is not null then 'used'
         when s.expires_at <= now() then 'expired'
         else 'waiting' end,
    (select st.name from public.stores st where st.id = s.store_id),
    s.order_id;
end;
$$;

-- Family: stop a code before it is used.
create or replace function public.cancel_cart_share(p_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.cart_share_codes s set expires_at = now()
   where s.id = p_id and s.used_at is null and public.is_home_member(s.home_id);
end;
$$;

-- Store: open a family's cart from its QR link token or 6-digit code. Returns the new order,
-- or null when no live code matches (returned, not raised, so the miss is kept).
create or replace function public.store_open_cart_share(p_code text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  st public.stores%rowtype;
  s public.cart_share_codes%rowtype;
  v text := btrim(coalesce(p_code, ''));
  oid uuid;
  n int;
begin
  select * into st from public.stores where owner_id = (select auth.uid());
  if st.id is null then
    raise exception 'Only stores on OneCart360 can open a cart code' using errcode = '42501';
  end if;
  if st.status <> 'approved' then
    raise exception 'Your store is waiting for approval' using errcode = '42501';
  end if;

  if (select count(*) from public.cart_share_misses m
       where m.store_id = st.id and m.at > now() - interval '15 minutes') >= 10 then
    raise exception 'Too many wrong codes. Please wait 15 minutes and try again' using errcode = 'P0001';
  end if;

  if v ~ '^[0-9]{6}$' then
    select * into s from public.cart_share_codes c
     where c.code = v and c.used_at is null and c.expires_at > now()
     order by c.created_at desc limit 1 for update;
  elsif v ~ '^[0-9a-f]{36}$' then
    select * into s from public.cart_share_codes c where c.token = v for update;
  end if;

  if s.id is null then
    insert into public.cart_share_misses (store_id) values (st.id);
    return null;
  end if;
  if s.used_at is not null then
    if s.store_id = st.id and s.order_id is not null then
      return s.order_id;  -- the same shop scanned twice: open the same order
    end if;
    raise exception 'This code has already been used. Ask the family to show a new one' using errcode = 'P0001';
  end if;
  if s.expires_at <= now() then
    raise exception 'This code has expired. Ask the family to show a new one' using errcode = 'P0001';
  end if;

  select count(*) into n from public.cart_items c where c.home_id = s.home_id;
  if n = 0 then
    raise exception 'The family''s cart is empty' using errcode = '22023';
  end if;

  update public.store_orders
     set status = 'closed', closed_at = now(), close_reason = 'Replaced by a newer request'
   where home_id = s.home_id and store_id = st.id and status in ('sent', 'quoted');

  insert into public.store_orders (batch_id, home_id, store_id, sent_by)
  values (gen_random_uuid(), s.home_id, st.id, s.created_by)
  returning id into oid;

  insert into public.store_order_lines (order_id, position, item_id, name, quantity, unit, brand)
  select oid, row_number() over (order by c.created_at), c.item_id,
         coalesce(i.name || coalesce(' · ' || i.variant, ''), c.name), c.quantity, c.unit,
         (select left(br.name, 80)
            from public.item_brand_choices bc
            join public.brands br on br.id = bc.brand_id
           where bc.item_id = c.item_id
             and (bc.shop is null or lower(btrim(bc.shop)) = lower(btrim(st.name)))
           order by bc.choice
           limit 1)
    from public.cart_items c
    left join public.inventory_items i on i.id = c.item_id
   where c.home_id = s.home_id;

  update public.cart_share_codes set used_at = now(), store_id = st.id, order_id = oid where id = s.id;

  -- Logged as the family member who showed the code, not the shop.
  insert into public.activity_log (home_id, user_id, action, item_id, details)
  values (s.home_id, s.created_by, 'order_sent', null,
          jsonb_build_object('stores', jsonb_build_array(st.name), 'lines', n, 'via', 'qr'));
  return oid;
end;
$$;

revoke execute on function public.create_cart_share(uuid) from public, anon;
revoke execute on function public.cart_share_state(uuid) from public, anon;
revoke execute on function public.cancel_cart_share(uuid) from public, anon;
revoke execute on function public.store_open_cart_share(text) from public, anon;
grant execute on function public.create_cart_share(uuid) to authenticated;
grant execute on function public.cart_share_state(uuid) to authenticated;
grant execute on function public.cancel_cart_share(uuid) to authenticated;
grant execute on function public.store_open_cart_share(text) to authenticated;

insert into public.app_features (key, label, description, enabled) values
  ('cart_qr', 'Show cart QR code in the shop',
   'A "Show cart QR" button on the cart page; a store scans it to open the cart as an order. Off hides the button.', true)
on conflict (key) do nothing;

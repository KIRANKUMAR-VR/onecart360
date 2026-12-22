-- Brands go to stores (Dec 2026).
-- store_order_lines.brand: the family's brand for that item at this store, copied when the
--   cart is sent (the first of their up-to-3 choices that is for "any shop" or for this
--   store by name). Empty = no brand preference, the store offers what it has.
-- store_order_lines.alt_brand: a different brand the store offers in its reply.

alter table public.store_order_lines
  add column brand text check (brand is null or length(brand) between 1 and 80),
  add column alt_brand text check (alt_brand is null or length(alt_brand) between 1 and 80);

create or replace function public.send_cart_to_stores(p_home_id uuid, p_store_ids uuid[], p_cart_item_ids uuid[] default null::uuid[])
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
     where c.home_id = p_home_id and (p_cart_item_ids is null or c.id = any (p_cart_item_ids));

    names := names || st.name;
  end loop;

  perform public.log_activity(p_home_id, 'order_sent', null,
    jsonb_build_object('stores', to_jsonb(names), 'lines', n));
  return b;
end;
$function$;

create or replace function public.store_reply(p_order_id uuid, p_lines jsonb, p_delivery_charge numeric default 0, p_eta text default null::text, p_note text default null::text)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  o public.store_orders%rowtype;
  l jsonb;
  ln public.store_order_lines%rowtype;
  avail boolean;
  alt text;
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
    alt := left(nullif(btrim(coalesce(l ->> 'alt_brand', '')), ''), 80);
    if alt is not null and ln.brand is not null and lower(alt) = lower(ln.brand) then
      alt := null;
    end if;
    update public.store_order_lines
       set available = avail,
           offer_qty = case when avail then coalesce((l ->> 'quantity')::numeric, ln.quantity) end,
           price     = case when avail then (l ->> 'price')::numeric end,
           alt_brand = case when avail then alt end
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
$function$;

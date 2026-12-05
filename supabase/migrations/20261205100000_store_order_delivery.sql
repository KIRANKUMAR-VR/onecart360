-- Phase 6c: after the family approves a store's reply.
--   store: Preparing -> Out for delivery -> Delivered, and "Payment received"
--   family: "Received" adds the items to stock (as a purchase from that
--           store), "Pay by UPI" in their own UPI app, "Mark as paid"
-- Payment stays between the family and the store (cash or UPI); OneCart360
-- never holds money.

alter table public.store_orders drop constraint store_orders_status_check;
alter table public.store_orders add constraint store_orders_status_check
  check (status in ('sent', 'quoted', 'accepted', 'completed', 'store_declined', 'cancelled', 'closed'));

alter table public.store_orders
  add column delivery_status text check (delivery_status in ('preparing', 'out_for_delivery', 'delivered')),
  add column preparing_at timestamptz,
  add column out_for_delivery_at timestamptz,
  add column delivered_at timestamptz,
  add column received_at timestamptz,
  add column received_by uuid references auth.users(id) on delete set null,
  add column purchase_id uuid references public.purchases(id) on delete set null,
  add column paid_at timestamptz,
  add column paid_method text check (paid_method in ('cash', 'upi')),
  add column paid_marked_by uuid references auth.users(id) on delete set null,
  add column payment_confirmed_at timestamptz;

create index store_orders_received_by on public.store_orders (received_by);
create index store_orders_purchase on public.store_orders (purchase_id);
create index store_orders_paid_marked_by on public.store_orders (paid_marked_by);

-- ---------------------------------------------------------------------------
-- Store: delivery progress (forward only)
-- ---------------------------------------------------------------------------
create or replace function public.store_set_delivery(p_order_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.store_orders%rowtype;
  rank_now int;
  rank_new int;
begin
  select * into o from public.store_orders where id = p_order_id for update;
  if o.id is null or not public.is_store_owner(o.store_id) then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  if o.status <> 'accepted' then
    raise exception 'Only approved orders can be updated' using errcode = 'P0001';
  end if;
  rank_new := array_position(array['preparing', 'out_for_delivery', 'delivered'], p_status);
  if rank_new is null then
    raise exception 'Unknown delivery step' using errcode = '22023';
  end if;
  rank_now := coalesce(array_position(array['preparing', 'out_for_delivery', 'delivered'], o.delivery_status), 0);
  if rank_new <= rank_now then
    raise exception 'This order is already at that step' using errcode = 'P0001';
  end if;

  update public.store_orders
     set delivery_status     = p_status,
         preparing_at        = coalesce(preparing_at, now()),
         out_for_delivery_at = case when rank_new >= 2 then coalesce(out_for_delivery_at, now()) else out_for_delivery_at end,
         delivered_at        = case when rank_new >= 3 then coalesce(delivered_at, now()) else delivered_at end
   where id = o.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Family: received. Adds what arrived to stock as a purchase from the store,
-- takes it off the cart, and completes the order.
-- p_lines (optional): [{"line_id": uuid, "quantity": n}] — what actually came;
-- left out = every available line, at the quantity the store offered.
-- ---------------------------------------------------------------------------
create or replace function public.receive_store_order(p_order_id uuid, p_lines jsonb default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.store_orders%rowtype;
  ln record;
  qty numeric;
  payload jsonb := '[]';
  items_sum numeric := 0;
  pid uuid;
  sname text;
begin
  select * into o from public.store_orders where id = p_order_id for update;
  if o.id is null or not public.is_home_member(o.home_id) then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  if o.status <> 'accepted' then
    raise exception 'This order can''t be received now' using errcode = 'P0001';
  end if;

  for ln in
    select l.*, i.home_id as item_home
      from public.store_order_lines l
      left join public.inventory_items i on i.id = l.item_id
     where l.order_id = o.id and l.available
     order by l.position
  loop
    if p_lines is null then
      qty := coalesce(ln.offer_qty, ln.quantity);
    else
      select (x ->> 'quantity')::numeric into qty
        from jsonb_array_elements(p_lines) x
       where (x ->> 'line_id')::uuid = ln.id;
    end if;
    continue when qty is null or qty <= 0;

    payload := payload || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'item_id', case when ln.item_home = o.home_id then ln.item_id end,
      'name', ln.name,
      'quantity', qty,
      'unit', ln.unit,
      'price', case when ln.price is null then null
                    else round(ln.price * qty / nullif(coalesce(ln.offer_qty, ln.quantity), 0), 2) end)));
    items_sum := items_sum + coalesce(round(ln.price * qty / nullif(coalesce(ln.offer_qty, ln.quantity), 0), 2), 0);

    -- Lines typed into the cart by hand have no stock item yet: take them off
    -- the cart by name (record_purchase clears the ones linked to an item).
    if ln.item_id is null then
      perform set_config('onecart.system_edit', 'on', true);
      delete from public.cart_items
       where home_id = o.home_id and item_id is null and lower(name) = lower(ln.name);
      perform set_config('onecart.system_edit', 'off', true);
    end if;
  end loop;

  if jsonb_array_length(payload) = 0 then
    raise exception 'Tick at least one item that arrived' using errcode = '22023';
  end if;

  pid := public.record_purchase(
    o.home_id, payload, o.store_id, (now() at time zone 'Asia/Kolkata')::date,
    items_sum + coalesce(o.delivery_charge, 0));

  update public.store_orders
     set status          = 'completed',
         received_at     = now(),
         received_by     = (select auth.uid()),
         purchase_id     = pid,
         delivery_status = 'delivered',
         delivered_at    = coalesce(delivered_at, now())
   where id = o.id;

  select name into sname from public.stores where id = o.store_id;
  perform public.log_activity(o.home_id, 'order_received', null,
    jsonb_build_object('store', sname, 'lines', jsonb_array_length(payload)));
  return pid;
end;
$$;

-- ---------------------------------------------------------------------------
-- Payment (outside the app): the family marks it paid, the store confirms
-- ---------------------------------------------------------------------------
create or replace function public.mark_store_order_paid(p_order_id uuid, p_method text)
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
  if o.status not in ('accepted', 'completed') then
    raise exception 'Only approved orders can be paid' using errcode = 'P0001';
  end if;
  if p_method not in ('cash', 'upi') then
    raise exception 'Choose cash or UPI' using errcode = '22023';
  end if;
  if o.paid_at is not null then
    raise exception 'This order is already marked as paid' using errcode = 'P0001';
  end if;
  update public.store_orders
     set paid_at = now(), paid_method = p_method, paid_marked_by = (select auth.uid())
   where id = o.id;

  select name into sname from public.stores where id = o.store_id;
  perform public.log_activity(o.home_id, 'order_paid', null,
    jsonb_build_object('store', sname, 'method', p_method,
                       'total', coalesce(o.items_total, 0) + coalesce(o.delivery_charge, 0)));
end;
$$;

create or replace function public.store_confirm_payment(p_order_id uuid)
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
  if o.status not in ('accepted', 'completed') then
    raise exception 'Only approved orders can be paid' using errcode = 'P0001';
  end if;
  update public.store_orders
     set payment_confirmed_at = coalesce(payment_confirmed_at, now())
   where id = o.id;
end;
$$;

-- The family can cancel an approved order only until it leaves the store.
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
  if o.delivery_status in ('out_for_delivery', 'delivered') then
    raise exception 'The order is already on its way — call the store to cancel' using errcode = 'P0001';
  end if;
  update public.store_orders
     set status = 'cancelled', closed_at = now(), close_reason = 'Cancelled by the family'
   where id = o.id;
end;
$$;

-- The store keeps the delivery details after the family receives the order.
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
     and o.status in ('accepted', 'completed')
     and public.is_store_owner(o.store_id);
$$;

revoke execute on function public.store_set_delivery(uuid, text) from public, anon;
revoke execute on function public.receive_store_order(uuid, jsonb) from public, anon;
revoke execute on function public.mark_store_order_paid(uuid, text) from public, anon;
revoke execute on function public.store_confirm_payment(uuid) from public, anon;
grant execute on function public.store_set_delivery(uuid, text) to authenticated;
grant execute on function public.receive_store_order(uuid, jsonb) to authenticated;
grant execute on function public.mark_store_order_paid(uuid, text) to authenticated;
grant execute on function public.store_confirm_payment(uuid) to authenticated;

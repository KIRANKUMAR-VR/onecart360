-- Stock status (17 Dec 2026). Families no longer track how much of an item is
-- at home: each item is Have, Low or Over. Low or Over puts the item in the
-- cart at its "When you buy" amount (buy_quantity); buying sets it back to Have.
--
-- quantity, low_level and target_level stay for now so phones still running the
-- old app keep working: their quantity changes are turned into a status. They
-- are removed in a later clean-up.

alter table public.inventory_items
  add column stock_status text not null default 'have' check (stock_status in ('have', 'low', 'out')),
  add column buy_quantity numeric check (buy_quantity is null or buy_quantity > 0);

-- Move today's data: quantity 0 is Over, at or below the low level is Low,
-- anything else is Have. The "When you buy" amount is the gap between the low
-- and full levels, else the full level, else the OneCart pick's usual amount.
update public.inventory_items i
   set stock_status = case
         when i.quantity <= 0 then 'out'
         when i.low_level is not null and i.quantity <= i.low_level then 'low'
         else 'have'
       end,
       buy_quantity = coalesce(
         case when i.target_level > coalesce(i.low_level, 0) then i.target_level - coalesce(i.low_level, 0) end,
         nullif(i.low_level, 0),
         (select nullif(p.default_target - coalesce(p.default_low, 0), 0) from public.products p where p.id = i.product_id and p.default_target > coalesce(p.default_low, 0)),
         1);

-- The cart follows the status.
create or replace function public.sync_cart_for_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  need numeric;
  line public.cart_items%rowtype;
begin
  select * into line from public.cart_items where home_id = new.home_id and item_id = new.id;
  need := coalesce(new.buy_quantity, 1);

  if new.stock_status in ('low', 'out') then
    if line.id is null then
      insert into public.cart_items (home_id, item_id, product_id, name, quantity, unit, source)
      values (new.home_id, new.id, new.product_id,
              new.name || coalesce(' (' || new.variant || ')', ''), need, new.unit, 'low_stock');
    elsif not line.edited_by_hand and line.source = 'low_stock' then
      perform set_config('onecart.system_edit', 'on', true);
      update public.cart_items
         set quantity = greatest(line.quantity, need), unit = new.unit
       where id = line.id;
      perform set_config('onecart.system_edit', 'off', true);
    end if;
  elsif line.id is not null and line.source = 'low_stock' and not line.edited_by_hand then
    perform set_config('onecart.system_edit', 'on', true);
    delete from public.cart_items where id = line.id;
    perform set_config('onecart.system_edit', 'off', true);
  end if;

  return new;
end;
$$;

drop trigger if exists inventory_items_sync_cart on public.inventory_items;
create trigger inventory_items_sync_cart
  after insert or update of stock_status, buy_quantity on public.inventory_items
  for each row execute function public.sync_cart_for_item();

-- Have, Low or Over, from the app.
create or replace function public.set_item_status(p_item_id uuid, p_status text)
returns public.inventory_items
language plpgsql
security definer
set search_path = ''
as $$
declare
  it public.inventory_items%rowtype;
  old_status text;
begin
  if p_status not in ('have', 'low', 'out') then
    raise exception 'Choose Have, Low or Over' using errcode = '22023';
  end if;
  select * into it from public.inventory_items where id = p_item_id for update;
  if it.id is null or not public.is_home_member(it.home_id) then
    raise exception 'Item not found' using errcode = 'P0002';
  end if;
  old_status := it.stock_status;
  if old_status = p_status then
    return it;
  end if;

  update public.inventory_items
     set stock_status = p_status, updated_by = (select auth.uid())
   where id = p_item_id
   returning * into it;

  perform public.log_activity(it.home_id, 'status_set', it.id,
    jsonb_build_object('name', it.name || coalesce(' (' || it.variant || ')', ''), 'from', old_status, 'to', p_status));
  return it;
end;
$$;
revoke execute on function public.set_item_status(uuid, text) from public, anon;
grant execute on function public.set_item_status(uuid, text) to authenticated;

-- Old app versions still send quantities: keep the quantity and turn it into a status.
create or replace function public.status_for_quantity(p_quantity numeric, p_low numeric)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_quantity <= 0 then 'out'
    when p_low is not null and p_quantity <= p_low then 'low'
    else 'have'
  end;
$$;

create or replace function public.adjust_item_quantity(p_item_id uuid, p_delta numeric)
returns public.inventory_items
language plpgsql
security definer
set search_path = ''
as $$
declare
  it public.inventory_items%rowtype;
begin
  select * into it from public.inventory_items where id = p_item_id for update;
  if it.id is null or not public.is_home_member(it.home_id) then
    raise exception 'Item not found' using errcode = 'P0002';
  end if;

  update public.inventory_items
     set quantity     = greatest(0, quantity + p_delta),
         stock_status = public.status_for_quantity(greatest(0, quantity + p_delta), low_level),
         updated_by   = (select auth.uid())
   where id = p_item_id
   returning * into it;

  perform public.log_activity(it.home_id, 'quantity_changed', it.id,
    jsonb_build_object('name', it.name, 'delta', p_delta, 'quantity', it.quantity, 'unit', it.unit));
  return it;
end;
$$;

create or replace function public.set_item_quantity(p_item_id uuid, p_quantity numeric)
returns public.inventory_items
language plpgsql
security definer
set search_path = ''
as $$
declare
  it public.inventory_items%rowtype;
  old_qty numeric;
begin
  if p_quantity < 0 then
    raise exception 'Quantity cannot be negative' using errcode = '22023';
  end if;
  select * into it from public.inventory_items where id = p_item_id for update;
  if it.id is null or not public.is_home_member(it.home_id) then
    raise exception 'Item not found' using errcode = 'P0002';
  end if;
  old_qty := it.quantity;

  update public.inventory_items
     set quantity     = p_quantity,
         stock_status = public.status_for_quantity(p_quantity, low_level),
         updated_by   = (select auth.uid())
   where id = p_item_id
   returning * into it;

  perform public.log_activity(it.home_id, 'quantity_set', it.id,
    jsonb_build_object('name', it.name, 'from', old_qty, 'to', p_quantity, 'unit', it.unit));
  return it;
end;
$$;

-- Bought means Have, whichever way it is recorded. The amount bought is still
-- kept in purchase history.
create or replace function public.buy_cart_items(p_home_id uuid, p_lines jsonb, p_total numeric default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  pid uuid;
  l jsonb;
  line public.cart_items%rowtype;
  it public.inventory_items%rowtype;
  pr public.products%rowtype;
  bought numeric;
  remaining numeric;
  names text[] := '{}';
  base_name text;
begin
  if not public.is_home_member(p_home_id) then
    raise exception 'Home not found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Choose at least one item' using errcode = '22023';
  end if;
  if p_total is not null and p_total < 0 then
    raise exception 'Total cannot be negative' using errcode = '22023';
  end if;

  insert into public.purchases (home_id, total, entered_by)
  values (p_home_id, p_total, (select auth.uid()))
  returning id into pid;

  for l in select * from jsonb_array_elements(p_lines) loop
    bought := (l ->> 'quantity')::numeric;
    if bought is null or bought <= 0 then
      raise exception 'Enter a quantity above zero' using errcode = '22023';
    end if;

    select * into line from public.cart_items
     where id = (l ->> 'cart_item_id')::uuid and home_id = p_home_id
     for update;
    if line.id is null then
      raise exception 'This item is no longer in the cart' using errcode = 'P0002';
    end if;

    it := null;
    pr := null;
    if line.item_id is not null then
      select * into it from public.inventory_items where id = line.item_id for update;
    else
      if line.product_id is not null then
        select * into pr from public.products where id = line.product_id;
      end if;
      base_name := coalesce(pr.name, line.name);
      insert into public.inventory_items
        (home_id, product_id, name, variant, category_id, quantity, unit, low_level, target_level, buy_quantity, created_by, updated_by)
      values
        (p_home_id, pr.id, base_name, pr.variant, pr.category_id, 0, line.unit,
         pr.default_low, pr.default_target, bought, (select auth.uid()), (select auth.uid()))
      on conflict (home_id, lower(name), lower(variant)) do update set updated_by = excluded.updated_by
      returning * into it;
    end if;

    update public.inventory_items
       set quantity     = quantity + public.convert_quantity(bought, line.unit::text, it.unit::text),
           stock_status = 'have',
           stocked_at   = current_date,
           updated_by   = (select auth.uid())
     where id = it.id;

    insert into public.purchase_lines (purchase_id, item_id, name, quantity, unit)
    values (pid, it.id, line.name, bought, line.unit);

    remaining := line.quantity - bought;
    perform set_config('onecart.system_edit', 'on', true);
    if remaining > 0 then
      if line.item_id is null then
        delete from public.cart_items where id = line.id;
        insert into public.cart_items (home_id, item_id, product_id, name, quantity, unit, source, added_by, edited_by_hand)
        values (p_home_id, it.id, line.product_id, line.name, remaining, line.unit, line.source, line.added_by, true)
        on conflict (home_id, item_id) where item_id is not null
        do update set quantity = public.cart_items.quantity + excluded.quantity;
      else
        update public.cart_items set quantity = remaining where id = line.id;
      end if;
      if not found then
        -- Setting the item to Have removed the line; put the rest back under the same id.
        insert into public.cart_items (id, home_id, item_id, product_id, name, quantity, unit, source, added_by, edited_by_hand)
        values (line.id, p_home_id, it.id, line.product_id, line.name, remaining, line.unit, line.source, line.added_by, true)
        on conflict (home_id, item_id) where item_id is not null
        do update set quantity = excluded.quantity;
      end if;
    else
      delete from public.cart_items where id = line.id;
    end if;
    perform set_config('onecart.system_edit', 'off', true);

    names := names || line.name;
  end loop;

  perform public.log_activity(p_home_id, 'cart_bought', null,
    jsonb_build_object('purchase_id', pid, 'names', to_jsonb(names), 'total', p_total));
  return pid;
end;
$$;

-- Record shopping, bill scan and store orders received all go through here.
create or replace function public.record_purchase(
  p_home_id uuid, p_lines jsonb, p_store_id uuid default null,
  p_purchased_on date default current_date, p_total numeric default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  pid uuid;
  l jsonb;
  it public.inventory_items%rowtype;
  pr public.products%rowtype;
  line public.cart_items%rowtype;
  line_unit text;
  qty numeric;
  left_in_cart numeric;
  names text[] := '{}';
begin
  if not public.is_home_member(p_home_id) then
    raise exception 'Home not found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'A purchase needs at least one item' using errcode = '22023';
  end if;
  if p_purchased_on > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'The shopping date cannot be in the future' using errcode = '22023';
  end if;
  if p_total is not null and p_total < 0 then
    raise exception 'Total cannot be negative' using errcode = '22023';
  end if;

  insert into public.purchases (home_id, store_id, purchased_on, total, entered_by)
  values (p_home_id, p_store_id, coalesce(p_purchased_on, current_date), p_total, (select auth.uid()))
  returning id into pid;

  for l in select * from jsonb_array_elements(p_lines) loop
    qty := (l ->> 'quantity')::numeric;
    if qty is null or qty <= 0 then
      raise exception 'Enter a quantity above zero for every item' using errcode = '22023';
    end if;
    line_unit := l ->> 'unit';
    it := null;
    pr := null;

    if l ->> 'item_id' is not null then
      select * into it from public.inventory_items
       where id = (l ->> 'item_id')::uuid and home_id = p_home_id for update;
      if it.id is null then
        raise exception 'An item is no longer in this home' using errcode = 'P0002';
      end if;
    else
      if l ->> 'product_id' is not null then
        select * into pr from public.products where id = (l ->> 'product_id')::uuid;
      end if;
      if pr.id is null and nullif(trim(l ->> 'name'), '') is null then
        raise exception 'Enter a name for every item' using errcode = '22023';
      end if;
      insert into public.inventory_items
        (home_id, product_id, name, variant, category_id, quantity, unit, low_level, target_level, buy_quantity, created_by, updated_by)
      values
        (p_home_id, pr.id, coalesce(pr.name, trim(l ->> 'name')), pr.variant, pr.category_id, 0,
         coalesce(pr.unit::text, line_unit)::public.unit_type, pr.default_low, pr.default_target,
         case when line_unit is null or line_unit = coalesce(pr.unit::text, line_unit) then qty end,
         (select auth.uid()), (select auth.uid()))
      on conflict (home_id, lower(name), lower(variant)) do update set updated_by = excluded.updated_by
      returning * into it;
    end if;
    line_unit := coalesce(line_unit, it.unit::text);

    update public.inventory_items
       set quantity     = quantity + public.convert_quantity(qty, line_unit, it.unit::text),
           stock_status = 'have',
           expiry_date  = coalesce((l ->> 'expiry_date')::date, expiry_date),
           stocked_at   = coalesce(p_purchased_on, current_date),
           updated_by   = (select auth.uid())
     where id = it.id;

    insert into public.purchase_lines (purchase_id, item_id, name, quantity, unit, price, expiry_date)
    values (pid, it.id, it.name || coalesce(' (' || it.variant || ')', ''), qty, line_unit::public.unit_type,
            (l ->> 'price')::numeric, (l ->> 'expiry_date')::date);

    select * into line from public.cart_items where home_id = p_home_id and item_id = it.id for update;
    if line.id is not null then
      left_in_cart := line.quantity - public.convert_quantity(qty, line_unit, line.unit::text);
      perform set_config('onecart.system_edit', 'on', true);
      if left_in_cart > 0 then
        update public.cart_items set quantity = left_in_cart where id = line.id;
      else
        delete from public.cart_items where id = line.id;
      end if;
      perform set_config('onecart.system_edit', 'off', true);
    end if;

    names := names || (it.name || coalesce(' (' || it.variant || ')', ''));
  end loop;

  perform public.log_activity(p_home_id, 'purchase_recorded', null,
    jsonb_build_object('purchase_id', pid, 'lines', jsonb_array_length(p_lines), 'names', to_jsonb(names), 'total', p_total));
  return pid;
end;
$$;

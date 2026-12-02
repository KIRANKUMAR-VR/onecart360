-- Phase 3: shopping cart actions and the activity log.
--
-- add_to_cart      : put an item (or a one-off thing) in the cart by hand
-- remove_from_cart : take a line out of the cart
-- buy_cart_items   : mark cart lines bought; stock goes up, a purchase is recorded,
--                    and anything bought only partly stays in the cart for the rest
-- Activity log      : items added or removed are now logged as well.

-- ---------------------------------------------------------------------------
-- Add to cart by hand
-- With an item: adds to an existing line for that item (or creates one).
-- Without an item: a one-off line (it becomes a stock item once bought).
-- ---------------------------------------------------------------------------
create or replace function public.add_to_cart(
  p_home_id    uuid,
  p_quantity   numeric,
  p_item_id    uuid default null,
  p_product_id uuid default null,
  p_name       text default null,
  p_unit       text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  it public.inventory_items%rowtype;
  pr public.products%rowtype;
  line_id uuid;
  line_name text;
  line_unit text;
begin
  if not public.is_home_member(p_home_id) then
    raise exception 'Home not found' using errcode = 'P0002';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Enter a quantity above zero' using errcode = '22023';
  end if;

  if p_item_id is not null then
    select * into it from public.inventory_items where id = p_item_id and home_id = p_home_id;
    if it.id is null then
      raise exception 'Item not found' using errcode = 'P0002';
    end if;
    line_name := it.name || coalesce(' (' || it.variant || ')', '');

    insert into public.cart_items (home_id, item_id, product_id, name, quantity, unit, source, added_by, edited_by_hand)
    values (p_home_id, it.id, it.product_id, line_name, p_quantity, it.unit, 'manual', (select auth.uid()), true)
    on conflict (home_id, item_id) where item_id is not null
    do update set quantity = public.cart_items.quantity + excluded.quantity,
                  edited_by_hand = true
    returning id into line_id;
  else
    if p_product_id is not null then
      select * into pr from public.products where id = p_product_id;
    end if;
    -- Already a stock item for this product in the home? Use that line instead.
    if pr.id is not null then
      select * into it from public.inventory_items where home_id = p_home_id and product_id = pr.id limit 1;
      if it.id is not null then
        return public.add_to_cart(p_home_id, p_quantity, it.id);
      end if;
    end if;
    line_name := coalesce(pr.name || coalesce(' (' || pr.variant || ')', ''), nullif(trim(p_name), ''));
    line_unit := coalesce(pr.unit::text, p_unit);
    if line_name is null or line_unit is null then
      raise exception 'Enter the item name and unit' using errcode = '22023';
    end if;
    insert into public.cart_items (home_id, item_id, product_id, name, quantity, unit, source, added_by, edited_by_hand)
    values (p_home_id, null, pr.id, line_name, p_quantity, line_unit::public.unit_type, 'manual', (select auth.uid()), true)
    returning id into line_id;
  end if;

  perform public.log_activity(p_home_id, 'cart_added', p_item_id,
    jsonb_build_object('name', line_name, 'quantity', p_quantity, 'unit', coalesce(it.unit::text, line_unit)));
  return line_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Remove from cart
-- ---------------------------------------------------------------------------
create or replace function public.remove_from_cart(p_cart_item_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  line public.cart_items%rowtype;
begin
  select * into line from public.cart_items where id = p_cart_item_id;
  if line.id is null or not public.is_home_member(line.home_id) then
    raise exception 'Cart item not found' using errcode = 'P0002';
  end if;
  delete from public.cart_items where id = line.id;
  perform public.log_activity(line.home_id, 'cart_removed', line.item_id,
    jsonb_build_object('name', line.name));
end;
$$;

-- ---------------------------------------------------------------------------
-- Mark cart lines bought
-- p_lines: [{"cart_item_id": uuid, "quantity": n}]  (quantity in the line's unit)
-- ---------------------------------------------------------------------------
create or replace function public.buy_cart_items(
  p_home_id uuid,
  p_lines   jsonb,
  p_total   numeric default null
)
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
      -- A one-off line: it becomes a stock item now that it is at home.
      if line.product_id is not null then
        select * into pr from public.products where id = line.product_id;
      end if;
      base_name := coalesce(pr.name, line.name);
      insert into public.inventory_items
        (home_id, product_id, name, variant, category_id, quantity, unit, low_level, target_level, created_by, updated_by)
      values
        (p_home_id, pr.id, base_name, pr.variant, pr.category_id, 0, line.unit,
         pr.default_low, pr.default_target, (select auth.uid()), (select auth.uid()))
      on conflict (home_id, lower(name), lower(variant)) do update set updated_by = excluded.updated_by
      returning * into it;
    end if;

    update public.inventory_items
       set quantity   = quantity + public.convert_quantity(bought, line.unit::text, it.unit::text),
           stocked_at = current_date,
           updated_by = (select auth.uid())
     where id = it.id;

    insert into public.purchase_lines (purchase_id, item_id, name, quantity, unit)
    values (pid, it.id, line.name, bought, line.unit);

    -- Bought in full: the line goes. Bought partly: the rest stays in the cart.
    -- (The stock update above may already have changed or removed a low-stock line.)
    remaining := line.quantity - bought;
    perform set_config('onecart.system_edit', 'on', true);
    if remaining > 0 then
      if line.item_id is null then
        -- The one-off line now belongs to a stock item; keep one line per item.
        delete from public.cart_items where id = line.id;
        insert into public.cart_items (home_id, item_id, product_id, name, quantity, unit, source, added_by, edited_by_hand)
        values (p_home_id, it.id, line.product_id, line.name, remaining, line.unit, line.source, line.added_by, true)
        on conflict (home_id, item_id) where item_id is not null
        do update set quantity = public.cart_items.quantity + excluded.quantity;
      else
        update public.cart_items set quantity = remaining where id = line.id;
      end if;
      if not found then
        -- The stock update removed the line; put the rest back under the same id.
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

revoke execute on function public.add_to_cart(uuid, numeric, uuid, uuid, text, text) from public, anon;
revoke execute on function public.remove_from_cart(uuid) from public, anon;
revoke execute on function public.buy_cart_items(uuid, jsonb, numeric) from public, anon;
grant execute on function public.add_to_cart(uuid, numeric, uuid, uuid, text, text) to authenticated;
grant execute on function public.remove_from_cart(uuid) to authenticated;
grant execute on function public.buy_cart_items(uuid, jsonb, numeric) to authenticated;

-- ---------------------------------------------------------------------------
-- Activity: log items added to or removed from a home by a person
-- ---------------------------------------------------------------------------
create or replace function public.log_item_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return null;  -- system jobs are not logged here
  end if;
  if tg_op = 'INSERT' then
    perform public.log_activity(new.home_id, 'item_added', new.id,
      jsonb_build_object('name', new.name || coalesce(' (' || new.variant || ')', ''),
                         'quantity', new.quantity, 'unit', new.unit));
  elsif tg_op = 'DELETE' then
    -- Skip when the whole home is being purged.
    if exists (select 1 from public.homes where id = old.home_id) then
      perform public.log_activity(old.home_id, 'item_removed', null,
        jsonb_build_object('name', old.name || coalesce(' (' || old.variant || ')', '')));
    end if;
  end if;
  return null;
end;
$$;
revoke execute on function public.log_item_change() from public, anon, authenticated;

create trigger inventory_items_log_insert after insert on public.inventory_items
  for each row execute function public.log_item_change();
create trigger inventory_items_log_delete after delete on public.inventory_items
  for each row execute function public.log_item_change();

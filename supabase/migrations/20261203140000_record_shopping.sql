-- Record shopping that did not go through the cart (bought at a shop, a
-- delivery, a gift). Stock goes up and the purchase shows in history.
--
-- Changes from the first version of record_purchase:
-- - a cart line for a bought item is reduced by what was bought, and stays
--   in the cart when only part was bought (agreed rule), instead of being
--   removed outright;
-- - quantities must be above zero; the shopping date cannot be in the future;
-- - the activity entry lists the item names.

create or replace function public.record_purchase(
  p_home_id      uuid,
  p_lines        jsonb,
  p_store_id     uuid default null,
  p_purchased_on date default current_date,
  p_total        numeric default null
)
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
        (home_id, product_id, name, variant, category_id, quantity, unit, low_level, target_level, created_by, updated_by)
      values
        (p_home_id, pr.id, coalesce(pr.name, trim(l ->> 'name')), pr.variant, pr.category_id, 0,
         coalesce(pr.unit::text, line_unit)::public.unit_type, pr.default_low, pr.default_target, (select auth.uid()), (select auth.uid()))
      on conflict (home_id, lower(name), lower(variant)) do update set updated_by = excluded.updated_by
      returning * into it;
    end if;
    line_unit := coalesce(line_unit, it.unit::text);

    update public.inventory_items
       set quantity    = quantity + public.convert_quantity(qty, line_unit, it.unit::text),
           expiry_date = coalesce((l ->> 'expiry_date')::date, expiry_date),
           stocked_at  = coalesce(p_purchased_on, current_date),
           updated_by  = (select auth.uid())
     where id = it.id;

    insert into public.purchase_lines (purchase_id, item_id, name, quantity, unit, price, expiry_date)
    values (pid, it.id, it.name || coalesce(' (' || it.variant || ')', ''), qty, line_unit::public.unit_type,
            (l ->> 'price')::numeric, (l ->> 'expiry_date')::date);

    -- Bought something that was on the list: take it off, or leave the rest.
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

revoke execute on function public.record_purchase(uuid, jsonb, uuid, date, numeric) from public, anon;
grant execute on function public.record_purchase(uuid, jsonb, uuid, date, numeric) to authenticated;

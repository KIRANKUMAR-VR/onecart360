-- Business rules that must run as one atomic step, so family members editing at
-- the same time never overwrite each other. Each checks membership itself.

-- ---------------------------------------------------------------------------
-- Activity log helper (internal)
-- ---------------------------------------------------------------------------
create or replace function public.log_activity(h uuid, act text, item uuid, info jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.activity_log (home_id, user_id, action, item_id, details)
  values (h, (select auth.uid()), act, item, info);
$$;
revoke execute on function public.log_activity(uuid, text, uuid, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Low stock -> cart (trigger)
-- Low or at the low level: add or update a low_stock line that refills to target.
-- Back above the low level: remove a line the app added, unless edited by hand.
-- ---------------------------------------------------------------------------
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

  if new.low_level is not null and new.quantity <= new.low_level then
    need := coalesce(new.target_level, new.low_level * 2) - new.quantity;
    if need <= 0 then
      need := new.low_level;  -- target not above low level: buy at least the low level
    end if;
    if line.id is null then
      insert into public.cart_items (home_id, item_id, product_id, name, quantity, unit, source)
      values (new.home_id, new.id, new.product_id,
              new.name || coalesce(' (' || new.variant || ')', ''), need, new.unit, 'low_stock');
    elsif not line.edited_by_hand then
      perform set_config('onecart.system_edit', 'on', true);
      update public.cart_items
         set quantity = greatest(line.quantity, need), unit = new.unit
       where id = line.id;
      perform set_config('onecart.system_edit', 'off', true);
    end if;
  elsif line.id is not null and line.source = 'low_stock' and not line.edited_by_hand then
    delete from public.cart_items where id = line.id;
  end if;

  return new;
end;
$$;

create trigger inventory_items_sync_cart
  after insert or update of quantity, low_level, target_level on public.inventory_items
  for each row execute function public.sync_cart_for_item();

-- A manual edit of a cart line's quantity marks it as edited by hand.
create or replace function public.mark_cart_edit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     and coalesce(current_setting('onecart.system_edit', true), 'off') <> 'on'
     and new.quantity is distinct from old.quantity then
    new.edited_by_hand := true;
  end if;
  return new;
end;
$$;
create trigger cart_items_mark_edit before update on public.cart_items
  for each row execute function public.mark_cart_edit();

-- ---------------------------------------------------------------------------
-- Stock changes
-- ---------------------------------------------------------------------------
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
     set quantity = greatest(0, quantity + p_delta), updated_by = (select auth.uid())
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
     set quantity = p_quantity, updated_by = (select auth.uid())
   where id = p_item_id
   returning * into it;

  perform public.log_activity(it.home_id, 'quantity_set', it.id,
    jsonb_build_object('name', it.name, 'from', old_qty, 'to', p_quantity, 'unit', it.unit));
  return it;
end;
$$;

-- ---------------------------------------------------------------------------
-- Record a purchase
-- p_lines: [{"item_id": uuid|null, "product_id": uuid|null, "name": text,
--            "quantity": n, "unit": text, "price": n|null, "expiry_date": date|null}]
-- Stock rises (with kg/g and L/ml conversion); bought items leave the cart.
-- A line with no item_id creates the inventory item.
-- ---------------------------------------------------------------------------
create or replace function public.record_purchase(
  p_home_id uuid,
  p_lines jsonb,
  p_store_id uuid default null,
  p_purchased_on date default current_date,
  p_total numeric default null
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
  line_unit text;
  add_qty numeric;
begin
  if not public.is_home_member(p_home_id) then
    raise exception 'Home not found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'A purchase needs at least one item' using errcode = '22023';
  end if;

  insert into public.purchases (home_id, store_id, purchased_on, total, entered_by)
  values (p_home_id, p_store_id, p_purchased_on, p_total, (select auth.uid()))
  returning id into pid;

  for l in select * from jsonb_array_elements(p_lines) loop
    line_unit := l ->> 'unit';
    it := null;
    pr := null;

    if l ->> 'item_id' is not null then
      select * into it from public.inventory_items
       where id = (l ->> 'item_id')::uuid and home_id = p_home_id for update;
      if it.id is null then
        raise exception 'Item % is not in this home', l ->> 'item_id' using errcode = 'P0002';
      end if;
    else
      -- Not yet in inventory: create it, taking defaults from the product list if picked.
      if l ->> 'product_id' is not null then
        select * into pr from public.products where id = (l ->> 'product_id')::uuid;
      end if;
      insert into public.inventory_items
        (home_id, product_id, name, variant, category_id, quantity, unit, low_level, target_level, created_by, updated_by)
      values
        (p_home_id, pr.id, coalesce(pr.name, l ->> 'name'), pr.variant, pr.category_id, 0,
         coalesce(pr.unit, line_unit), pr.default_low, pr.default_target, (select auth.uid()), (select auth.uid()))
      on conflict (home_id, lower(name), lower(variant)) do update set updated_by = excluded.updated_by
      returning * into it;
    end if;

    add_qty := public.convert_quantity((l ->> 'quantity')::numeric, line_unit, it.unit);

    update public.inventory_items
       set quantity    = quantity + add_qty,
           expiry_date = coalesce((l ->> 'expiry_date')::date, expiry_date),
           stocked_at  = p_purchased_on,
           updated_by  = (select auth.uid())
     where id = it.id;

    insert into public.purchase_lines (purchase_id, item_id, name, quantity, unit, price, expiry_date)
    values (pid, it.id, coalesce(l ->> 'name', it.name), (l ->> 'quantity')::numeric, line_unit,
            (l ->> 'price')::numeric, (l ->> 'expiry_date')::date);

    -- Bought items leave the cart (whatever its source).
    delete from public.cart_items where home_id = p_home_id and item_id = it.id;
  end loop;

  perform public.log_activity(p_home_id, 'purchase_recorded', null,
    jsonb_build_object('purchase_id', pid, 'lines', jsonb_array_length(p_lines)));
  return pid;
end;
$$;

-- ---------------------------------------------------------------------------
-- Recurring items -> cart (daily job)
-- Never adds the same cycle twice: next_run moves past today after each run.
-- ---------------------------------------------------------------------------
create or replace function public.next_recurring_date(d date, freq text, n int)
returns date
language sql
immutable
set search_path = ''
as $$
  select case freq
    when 'daily'   then d + 1
    when 'weekly'  then d + 7
    when 'monthly' then (d + interval '1 month')::date
    else d + n
  end;
$$;

create or replace function public.run_recurring_rules(p_today date default current_date)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  added int := 0;
  nxt date;
begin
  for r in
    select rr.*, i.home_id, i.name, i.variant, i.unit, i.product_id
      from public.recurring_rules rr
      join public.inventory_items i on i.id = rr.item_id
      join public.homes h on h.id = i.home_id
     where rr.next_run <= p_today
       and h.deleted_at is null
     for update of rr
  loop
    nxt := r.next_run;
    while nxt <= p_today loop
      nxt := public.next_recurring_date(nxt, r.frequency, r.every_n_days);
    end loop;
    update public.recurring_rules set next_run = nxt where id = r.id;

    -- Paused item, or whole home paused: skip this cycle.
    continue when r.paused_until is not null and r.paused_until >= p_today;
    continue when exists (select 1 from public.homes
                           where id = r.home_id and recurring_paused_until >= p_today);

    insert into public.cart_items (home_id, item_id, product_id, name, quantity, unit, source)
    values (r.home_id, r.item_id, r.product_id,
            r.name || coalesce(' (' || r.variant || ')', ''), r.quantity, r.unit, 'recurring')
    on conflict (home_id, item_id) where item_id is not null
    do update set quantity = greatest(public.cart_items.quantity, excluded.quantity);
    added := added + 1;
  end loop;
  return added;
end;
$$;
revoke execute on function public.run_recurring_rules(date) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Invites
-- ---------------------------------------------------------------------------
create or replace function public.accept_invite(p_token uuid)
returns uuid   -- the home joined
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.home_invites%rowtype;
  mem public.home_members%rowtype;
  u   record;
begin
  select * into inv from public.home_invites where token = p_token for update;
  if inv.id is null or inv.used_at is not null or inv.cancelled_at is not null or inv.expires_at < now() then
    raise exception 'This invite link is no longer valid' using errcode = 'P0001';
  end if;

  select * into mem from public.home_members where id = inv.member_id for update;
  select au.email, au.phone, p.mobile into u
    from auth.users au left join public.profiles p on p.id = au.id
   where au.id = (select auth.uid());

  -- Only the contact the owner registered may join.
  if not (
       (mem.email is not null and lower(mem.email) = lower(u.email))
    or (mem.mobile is not null and (mem.mobile = u.phone or mem.mobile = u.mobile))
  ) then
    raise exception 'This invite is for a different email or mobile number' using errcode = '42501';
  end if;

  update public.home_members set user_id = (select auth.uid()), status = 'active' where id = mem.id;
  update public.home_invites set used_at = now() where id = inv.id;
  perform public.log_activity(mem.home_id, 'member_joined', null, jsonb_build_object('name', mem.name));
  return mem.home_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Shared cart page for stores (no login, token only, snapshot only)
-- ---------------------------------------------------------------------------
create or replace function public.get_shared_cart(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'home_name', h.name,
           'address',   case when s.include_address then h.address end,
           'shared_by', coalesce(p.full_name, 'A OneCart360 user'),
           'phone',     p.mobile,
           'shared_at', s.shared_at,
           'expires_at', s.expires_at,
           'items',     s.items)
    from public.cart_shares s
    join public.homes h on h.id = s.home_id
    left join public.profiles p on p.id = s.shared_by
   where s.token = p_token
     and s.revoked_at is null
     and s.expires_at > now()
     and h.deleted_at is null;
$$;
grant execute on function public.get_shared_cart(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Deleting and restoring (30-day window)
-- ---------------------------------------------------------------------------
create or replace function public.delete_home(p_home_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_home_owner(p_home_id) then
    raise exception 'Only the owner can delete this home' using errcode = '42501';
  end if;
  update public.homes set deleted_at = now() where id = p_home_id and deleted_at is null;
end;
$$;

create or replace function public.restore_home(p_home_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_home_owner(p_home_id) then
    raise exception 'Only the owner can restore this home' using errcode = '42501';
  end if;
  update public.homes set deleted_at = null
   where id = p_home_id and deleted_at > now() - interval '30 days';
end;
$$;

create or replace function public.purge_deleted()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.homes where deleted_at < now() - interval '30 days';
  delete from auth.users u using public.profiles p
   where p.id = u.id and p.deleted_at < now() - interval '30 days';
$$;
revoke execute on function public.purge_deleted() from public, anon, authenticated;

-- Internal helpers are not callable from the app.
revoke execute on function public.sync_cart_for_item() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.add_owner_as_member() from public, anon, authenticated;

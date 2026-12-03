-- Phase 6a: store accounts.
-- A store is now a shop with its own OneCart360 login, approved by OneCart360
-- before families can see it. Each home keeps a list of its usual stores.
-- (The old per-home stores table was empty and is rebuilt here.)

-- ---------------------------------------------------------------------------
-- Stores
-- ---------------------------------------------------------------------------
drop policy if exists "stores: members all" on public.stores;
alter table public.stores drop constraint if exists stores_home_id_fkey;
alter table public.stores drop column if exists home_id;

alter table public.stores
  add column owner_id        uuid unique references auth.users(id) on delete cascade,
  add column owner_name      text,
  add column lat             numeric(9, 6),
  add column lng             numeric(9, 6),
  add column upi_id          text,
  add column delivery_km     numeric(4, 1) not null default 3,
  add column open_hours      text,
  add column status          text not null default 'pending'
                             check (status in ('pending', 'approved', 'rejected', 'suspended')),
  add column review_note     text,
  add column reviewed_by     uuid references auth.users(id) on delete set null,
  add column reviewed_at     timestamptz,
  add column updated_at      timestamptz not null default now();

alter table public.stores alter column owner_id set not null;
alter table public.stores
  add constraint stores_name_len check (char_length(trim(name)) between 2 and 80),
  add constraint stores_pincode_fmt check (pincode is null or pincode ~ '^\d{6}$'),
  add constraint stores_delivery_km check (delivery_km > 0 and delivery_km <= 25),
  add constraint stores_upi_fmt check (upi_id is null or upi_id ~ '^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$');

create index if not exists stores_status_pincode on public.stores (status, pincode);

create trigger stores_updated_at before update on public.stores
  for each row execute function public.set_updated_at();

-- Owners edit their shop details; only OneCart360 admins change the approval.
create or replace function public.guard_store_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.is_app_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.review_note := null;
    new.reviewed_by := null;
    new.reviewed_at := null;
  else
    new.status := old.status;
    new.review_note := old.review_note;
    new.reviewed_by := old.reviewed_by;
    new.reviewed_at := old.reviewed_at;
    new.owner_id := old.owner_id;
    -- A rejected store that fixes its details goes back to the queue.
    if old.status = 'rejected' then
      new.status := 'pending';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.guard_store_review() from public, anon, authenticated;

create trigger stores_guard_review before insert or update on public.stores
  for each row execute function public.guard_store_review();

create policy "stores: owner or approved read" on public.stores for select to authenticated
  using (owner_id = (select auth.uid()) or status = 'approved' or public.is_app_admin());
create policy "stores: owner creates" on public.stores for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "stores: owner or admin updates" on public.stores for update to authenticated
  using (owner_id = (select auth.uid()) or public.is_app_admin())
  with check (owner_id = (select auth.uid()) or public.is_app_admin());
create policy "stores: owner or admin deletes" on public.stores for delete to authenticated
  using (owner_id = (select auth.uid()) or public.is_app_admin());

-- ---------------------------------------------------------------------------
-- A home's usual stores
-- ---------------------------------------------------------------------------
create table public.home_stores (
  home_id  uuid not null references public.homes(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  added_by uuid references auth.users(id) on delete set null default auth.uid(),
  added_at timestamptz not null default now(),
  primary key (home_id, store_id)
);
create index home_stores_store on public.home_stores (store_id);
alter table public.home_stores enable row level security;

create policy "home stores: members read" on public.home_stores for select to authenticated
  using (public.is_home_member(home_id));
create policy "home stores: orderers add" on public.home_stores for insert to authenticated
  with check (public.can_place_orders(home_id)
              and exists (select 1 from public.stores s where s.id = store_id and s.status = 'approved'));
create policy "home stores: orderers remove" on public.home_stores for delete to authenticated
  using (public.can_place_orders(home_id));

-- ---------------------------------------------------------------------------
-- Admin: approve, reject or suspend a store
-- ---------------------------------------------------------------------------
create or replace function public.admin_review_store(p_store_id uuid, p_status text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_app_admin() then
    raise exception 'Only OneCart360 admins can review stores' using errcode = '42501';
  end if;
  if p_status not in ('approved', 'rejected', 'suspended', 'pending') then
    raise exception 'Unknown status %', p_status using errcode = '22023';
  end if;
  if p_status in ('rejected', 'suspended') and nullif(trim(p_note), '') is null then
    raise exception 'Give the store a reason' using errcode = '22023';
  end if;
  update public.stores
     set status = p_status,
         review_note = nullif(trim(p_note), ''),
         reviewed_by = (select auth.uid()),
         reviewed_at = now()
   where id = p_store_id;
  if not found then
    raise exception 'Store not found' using errcode = 'P0002';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Approved stores near a home: within the store's delivery distance of the
-- home's map location, or in the same pincode when either has no location.
-- ---------------------------------------------------------------------------
create or replace function public.stores_near(p_home_id uuid)
returns table (
  id uuid, name text, address text, pincode text, phone text, open_hours text,
  delivery_km numeric, distance_km numeric, saved boolean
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
         exists (select 1 from public.home_stores hs where hs.home_id = p_home_id and hs.store_id = d.id)
    from d
   where (d.dist is not null and d.dist <= d.delivery_km)
      or (d.dist is null and d.pincode is not null and d.pincode = d.home_pincode)
      or exists (select 1 from public.home_stores hs where hs.home_id = p_home_id and hs.store_id = d.id)
   order by d.dist nulls last, d.name;
$$;

-- ---------------------------------------------------------------------------
-- Old public shared-cart page: stores now log in (Phase 6b), so signed-out
-- visitors can no longer open a shared cart by link.
-- ---------------------------------------------------------------------------
revoke execute on function public.get_shared_cart(uuid) from public, anon;
grant execute on function public.get_shared_cart(uuid) to authenticated;

revoke execute on function public.admin_review_store(uuid, text, text) from public, anon;
revoke execute on function public.stores_near(uuid) from public, anon;
grant execute on function public.admin_review_store(uuid, text, text) to authenticated;
grant execute on function public.stores_near(uuid) to authenticated;

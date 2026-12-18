-- Brand choices (Dec 2026).
-- 1. brands: one row per brand. Admin-approved brands are shown to everyone; a brand a
--    family types waits for approval, but that family keeps using it either way.
-- 2. product_brands: which brands go with which OneCart product, in starter order, with a
--    count of how many homes picked each one (most picked shows first).
-- 3. item_brand_choices: a home's up to 3 ranked brands for one of its items, each with an
--    optional shop (null = any shop). Private to the home.
-- Logos: logo_path stays empty until a brand partners with us and gives its own logo.
-- The app shows a coloured name chip instead.

create table public.brands (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (length(btrim(name)) between 1 and 80),
  parent_brand_id  uuid references public.brands (id) on delete set null,
  shop_only        text check (shop_only is null or length(shop_only) between 1 and 40),
  chip_color       text check (chip_color is null or chip_color ~ '^#[0-9A-Fa-f]{6}$'),
  logo_path        text check (logo_path is null or length(logo_path) < 300),
  status           text not null default 'pending' check (status in ('approved', 'pending', 'rejected')),
  created_by       uuid references auth.users (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  reviewed_at      timestamptz
);
create unique index brands_name_key on public.brands (lower(btrim(name)));
create index brands_status_idx on public.brands (status) where status <> 'approved';

create table public.product_brands (
  product_id  uuid not null references public.products (id) on delete cascade,
  brand_id    uuid not null references public.brands (id) on delete cascade,
  rank        smallint not null default 99,
  pick_count  integer not null default 0,
  primary key (product_id, brand_id)
);
create index product_brands_brand_idx on public.product_brands (brand_id);

create table public.item_brand_choices (
  item_id     uuid not null references public.inventory_items (id) on delete cascade,
  choice      smallint not null check (choice between 1 and 3),
  brand_id    uuid not null references public.brands (id) on delete restrict,
  shop        text check (shop is null or length(shop) between 1 and 40),
  set_by      uuid references auth.users (id) on delete set null default auth.uid(),
  updated_at  timestamptz not null default now(),
  primary key (item_id, choice),
  unique (item_id, brand_id)
);
create index item_brand_choices_brand_idx on public.item_brand_choices (brand_id);

-- ---------- Who can see and change what ----------

-- Helpers run without row security, so the policies below do not loop into each other.
-- A brand one of my homes already uses (even if pending or rejected).
create or replace function public.my_home_uses_brand(p_brand uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.item_brand_choices c
    join public.inventory_items i on i.id = c.item_id
    where c.brand_id = p_brand and public.is_home_member(i.home_id)
  );
$$;

-- A brand I may pick: approved, typed by me, or already used in one of my homes.
create or replace function public.can_use_brand(p_brand uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.brands b
    where b.id = p_brand
      and (b.status = 'approved' or b.created_by = (select auth.uid()) or public.my_home_uses_brand(b.id))
  );
$$;

alter table public.brands enable row level security;
alter table public.product_brands enable row level security;
alter table public.item_brand_choices enable row level security;

-- Approved brands for everyone signed in; a pending or rejected brand only for whoever
-- typed it, a home that uses it, and admins.
create policy "brands: read" on public.brands
  for select to authenticated
  using (
    status = 'approved'
    or created_by = (select auth.uid())
    or public.is_app_admin()
    or public.my_home_uses_brand(id)
  );

-- A family can add a new brand, which waits for approval. Only admins approve or edit.
create policy "brands: members add pending" on public.brands
  for insert to authenticated
  with check (
    status = 'pending' and created_by = (select auth.uid())
    and parent_brand_id is null and logo_path is null and reviewed_at is null
  );
create policy "brands: admin add" on public.brands
  for insert to authenticated with check (public.is_app_admin());
create policy "brands: admin edit" on public.brands
  for update to authenticated using (public.is_app_admin()) with check (public.is_app_admin());
create policy "brands: admin delete" on public.brands
  for delete to authenticated using (public.is_app_admin());

create policy "product brands: read" on public.product_brands
  for select to authenticated using (true);
create policy "product brands: admin write" on public.product_brands
  for all to authenticated using (public.is_app_admin()) with check (public.is_app_admin());

create policy "brand choices: members read" on public.item_brand_choices
  for select to authenticated
  using (exists (select 1 from public.inventory_items i where i.id = item_id and public.is_home_member(i.home_id)));
create policy "brand choices: members add" on public.item_brand_choices
  for insert to authenticated
  with check (
    exists (select 1 from public.inventory_items i where i.id = item_id and public.is_home_member(i.home_id))
    and public.can_use_brand(brand_id)
  );
create policy "brand choices: members change" on public.item_brand_choices
  for update to authenticated
  using (exists (select 1 from public.inventory_items i where i.id = item_id and public.is_home_member(i.home_id)))
  with check (
    exists (select 1 from public.inventory_items i where i.id = item_id and public.is_home_member(i.home_id))
    and public.can_use_brand(brand_id)
  );
create policy "brand choices: members remove" on public.item_brand_choices
  for delete to authenticated
  using (exists (select 1 from public.inventory_items i where i.id = item_id and public.is_home_member(i.home_id)));

-- ---------- Popularity ----------
-- Each time a home picks an approved brand for a OneCart product, that product's count
-- for the brand goes up, so the most picked brands show first for everyone.
create or replace function public.count_brand_pick()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product uuid;
begin
  if tg_op = 'UPDATE' and new.brand_id = old.brand_id then
    return new;
  end if;
  select i.product_id into v_product from public.inventory_items i where i.id = new.item_id;
  if v_product is null then
    return new;
  end if;
  if exists (select 1 from public.brands b where b.id = new.brand_id and b.status = 'approved') then
    insert into public.product_brands (product_id, brand_id, pick_count)
    values (v_product, new.brand_id, 1)
    on conflict (product_id, brand_id) do update set pick_count = public.product_brands.pick_count + 1;
  end if;
  return new;
end;
$$;

create trigger item_brand_choices_count
  after insert or update of brand_id on public.item_brand_choices
  for each row execute function public.count_brand_pick();

create or replace function public.touch_brand_choice()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger item_brand_choices_touch
  before update on public.item_brand_choices
  for each row execute function public.touch_brand_choice();

grant select, insert, update, delete on public.brands, public.product_brands, public.item_brand_choices to authenticated;
revoke execute on function public.my_home_uses_brand(uuid), public.can_use_brand(uuid), public.count_brand_pick() from public, anon;
revoke execute on function public.count_brand_pick() from authenticated;
grant execute on function public.my_home_uses_brand(uuid), public.can_use_brand(uuid) to authenticated;

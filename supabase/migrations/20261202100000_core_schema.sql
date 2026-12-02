-- OneCart360 core schema (Phase 1)
-- Every home-owned table carries home_id; row-level security allows access only
-- to active members of that home. See "OneCart360 — Product Requirements & Design (v1)".

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Units an item can be kept in. kg/g and L/ml convert; the rest do not.
create domain public.unit_type as text
  check (value in ('kg', 'g', 'L', 'ml', 'pcs', 'pack', 'dozen', 'bunch'));

create or replace function public.convert_quantity(qty numeric, from_unit text, to_unit text)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
begin
  if from_unit = to_unit then return qty; end if;
  if from_unit = 'g'  and to_unit = 'kg' then return qty / 1000; end if;
  if from_unit = 'kg' and to_unit = 'g'  then return qty * 1000; end if;
  if from_unit = 'ml' and to_unit = 'L'  then return qty / 1000; end if;
  if from_unit = 'L'  and to_unit = 'ml' then return qty * 1000; end if;
  raise exception 'Cannot convert % to %', from_unit, to_unit using errcode = '22023';
end;
$$;

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text,
  mobile      text,
  email       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz   -- restorable for 30 days
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, mobile, email)
  values (
    new.id,
    new.raw_user_meta_data ->> 'full_name',
    coalesce(new.phone, new.raw_user_meta_data ->> 'phone'),
    new.email
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- OneCart360 staff. One role in v1, covering products and store approvals.
create table public.app_admins (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  role      text not null default 'admin' check (role in ('admin')),
  added_at  timestamptz not null default now()
);

create or replace function public.is_app_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.app_admins where user_id = (select auth.uid()));
$$;

-- ---------------------------------------------------------------------------
-- Homes and members
-- ---------------------------------------------------------------------------
create table public.homes (
  id                       uuid primary key default gen_random_uuid(),
  name                     text not null check (length(trim(name)) > 0),
  address                  text,
  pincode                  text,
  lat                      numeric(9, 6),
  lng                      numeric(9, 6),
  owner_id                 uuid not null references auth.users (id),
  recurring_paused_until   date,          -- pause all recurring items
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  deleted_at               timestamptz    -- restorable for 30 days
);
create index homes_owner_idx on public.homes (owner_id);
create trigger homes_updated_at before update on public.homes
  for each row execute function public.set_updated_at();

create table public.home_members (
  id                uuid primary key default gen_random_uuid(),
  home_id           uuid not null references public.homes (id) on delete cascade,
  user_id           uuid references auth.users (id) on delete set null,
  name              text not null check (length(trim(name)) > 0),
  mobile            text,
  email             text,
  status            text not null default 'invited'
                    check (status in ('invited', 'active', 'no_app', 'removed')),
  can_place_orders  boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create unique index home_members_user_uq   on public.home_members (home_id, user_id) where user_id is not null;
create unique index home_members_mobile_uq on public.home_members (home_id, mobile) where mobile is not null and status <> 'removed';
create unique index home_members_email_uq  on public.home_members (home_id, lower(email)) where email is not null and status <> 'removed';
create index home_members_user_idx on public.home_members (user_id);
create trigger home_members_updated_at before update on public.home_members
  for each row execute function public.set_updated_at();

create table public.home_invites (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null references public.home_members (id) on delete cascade,
  token       uuid not null unique default gen_random_uuid(),
  created_by  uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '7 days',
  used_at     timestamptz,
  cancelled_at timestamptz
);
create index home_invites_member_idx on public.home_invites (member_id);

-- Membership checks used by every policy. SECURITY DEFINER avoids policy recursion.
create or replace function public.is_home_member(h uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.home_members m
    join public.homes ho on ho.id = m.home_id
    where m.home_id = h
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and ho.deleted_at is null
  );
$$;

create or replace function public.is_home_owner(h uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.homes where id = h and owner_id = (select auth.uid()));
$$;

create or replace function public.can_place_orders(h uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_home_owner(h) or exists (
    select 1 from public.home_members m
    where m.home_id = h and m.user_id = (select auth.uid())
      and m.status = 'active' and m.can_place_orders
  );
$$;

-- The creator of a home becomes its owner and first active member.
create or replace function public.add_owner_as_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.profiles%rowtype;
begin
  select * into p from public.profiles where id = new.owner_id;
  insert into public.home_members (home_id, user_id, name, mobile, email, status, can_place_orders)
  values (new.id, new.owner_id, coalesce(nullif(p.full_name, ''), p.email, 'Owner'),
          p.mobile, p.email, 'active', true);
  return new;
end;
$$;
create trigger homes_add_owner after insert on public.homes
  for each row execute function public.add_owner_as_member();

-- ---------------------------------------------------------------------------
-- Catalogue
-- ---------------------------------------------------------------------------
create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  home_id     uuid references public.homes (id) on delete cascade,  -- null = OneCart360 template
  name        text not null check (length(trim(name)) > 0),
  sort_order  int not null default 100,
  created_at  timestamptz not null default now()
);
create unique index categories_name_uq on public.categories (home_id, lower(name)) nulls not distinct;

create table public.products (
  id                 uuid primary key default gen_random_uuid(),
  category_id        uuid not null references public.categories (id),
  subcategory        text,
  name               text not null,
  variant            text,
  unit               public.unit_type not null,
  pack_sizes         text,
  default_low        numeric check (default_low >= 0),
  default_target     numeric check (default_target >= 0),
  default_frequency  text check (default_frequency in ('daily', 'weekly', 'monthly')),
  keywords           text,
  is_active          boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create unique index products_name_variant_uq on public.products (lower(name), lower(variant)) nulls not distinct;
create index products_category_idx on public.products (category_id);
create index products_search_idx on public.products
  using gin ((lower(name || ' ' || coalesce(variant, '') || ' ' || coalesce(keywords, ''))) extensions.gin_trgm_ops);
create trigger products_updated_at before update on public.products
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Inventory, recurring, cart
-- ---------------------------------------------------------------------------
create table public.inventory_items (
  id            uuid primary key default gen_random_uuid(),
  home_id       uuid not null references public.homes (id) on delete cascade,
  product_id    uuid references public.products (id) on delete set null,
  name          text not null check (length(trim(name)) > 0),
  variant       text,
  category_id   uuid references public.categories (id) on delete set null,
  quantity      numeric not null default 0 check (quantity >= 0),
  unit          public.unit_type not null,
  low_level     numeric check (low_level >= 0),
  target_level  numeric check (target_level >= 0),
  expiry_date   date,
  stocked_at    date not null default current_date,  -- for shelf-life based expiry badges
  notes         text,
  created_by    uuid references auth.users (id) on delete set null,
  updated_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index inventory_items_name_uq on public.inventory_items (home_id, lower(name), lower(variant)) nulls not distinct;
create index inventory_items_home_idx on public.inventory_items (home_id);
create trigger inventory_items_updated_at before update on public.inventory_items
  for each row execute function public.set_updated_at();

create table public.recurring_rules (
  id             uuid primary key default gen_random_uuid(),
  item_id        uuid not null unique references public.inventory_items (id) on delete cascade,
  frequency      text not null check (frequency in ('daily', 'weekly', 'monthly', 'every_n_days')),
  every_n_days   int check (every_n_days > 0),
  quantity       numeric not null check (quantity > 0),
  next_run       date not null default current_date,
  paused_until   date,
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (frequency <> 'every_n_days' or every_n_days is not null)
);
create trigger recurring_rules_updated_at before update on public.recurring_rules
  for each row execute function public.set_updated_at();

create table public.cart_items (
  id              uuid primary key default gen_random_uuid(),
  home_id         uuid not null references public.homes (id) on delete cascade,
  item_id         uuid references public.inventory_items (id) on delete cascade,
  product_id      uuid references public.products (id) on delete set null,
  name            text not null,
  quantity        numeric not null check (quantity > 0),
  unit            public.unit_type not null,
  source          text not null check (source in ('low_stock', 'recurring', 'manual')),
  added_by        uuid references auth.users (id) on delete set null,
  edited_by_hand  boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index cart_items_item_uq on public.cart_items (home_id, item_id) where item_id is not null;
create index cart_items_home_idx on public.cart_items (home_id);
create trigger cart_items_updated_at before update on public.cart_items
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Stores, purchases, sharing, activity
-- ---------------------------------------------------------------------------
create table public.stores (
  id          uuid primary key default gen_random_uuid(),
  home_id     uuid not null references public.homes (id) on delete cascade,
  name        text not null,
  phone       text,
  address     text,
  pincode     text,
  created_at  timestamptz not null default now()
);
create index stores_home_idx on public.stores (home_id);

create table public.purchases (
  id            uuid primary key default gen_random_uuid(),
  home_id       uuid not null references public.homes (id) on delete cascade,
  store_id      uuid references public.stores (id) on delete set null,
  purchased_on  date not null default current_date,
  total         numeric check (total >= 0),
  entered_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index purchases_home_idx on public.purchases (home_id, purchased_on desc);

create table public.purchase_lines (
  id           uuid primary key default gen_random_uuid(),
  purchase_id  uuid not null references public.purchases (id) on delete cascade,
  item_id      uuid references public.inventory_items (id) on delete set null,
  name         text not null,
  quantity     numeric not null check (quantity > 0),
  unit         public.unit_type not null,
  price        numeric check (price >= 0),
  expiry_date  date
);
create index purchase_lines_purchase_idx on public.purchase_lines (purchase_id);

create table public.cart_shares (
  id               uuid primary key default gen_random_uuid(),
  home_id          uuid not null references public.homes (id) on delete cascade,
  store_id         uuid references public.stores (id) on delete set null,
  token            uuid not null unique default gen_random_uuid(),
  items            jsonb not null,
  include_address  boolean not null default false,
  shared_by        uuid references auth.users (id) on delete set null,
  shared_at        timestamptz not null default now(),
  expires_at       timestamptz not null default now() + interval '7 days',
  revoked_at       timestamptz
);
create index cart_shares_home_idx on public.cart_shares (home_id);

create table public.activity_log (
  id          bigint generated always as identity primary key,
  home_id     uuid not null references public.homes (id) on delete cascade,
  user_id     uuid references auth.users (id) on delete set null,
  action      text not null,
  item_id     uuid,
  details     jsonb,
  created_at  timestamptz not null default now()
);
create index activity_log_home_idx on public.activity_log (home_id, created_at desc);

-- Product suggestions (Dec 2026).
-- Families can let OneCart learn from items they add that aren't OneCart products
-- (typed, pasted or from a bill scan). They are asked once per home; only homes
-- that said yes count, and only items added after they said yes.
-- What's kept: the item name and how many homes have it, never which home.
-- An AI check (server side) matches each name to an existing product, saved as
-- another name for it, or proposes a new product. A new product joins OneCart
-- products automatically once enough homes have it (admin setting, default 10).

-- 1. The home's answer: null = not asked yet.
alter table public.homes add column suggest_products boolean;

-- 2. Admin settings.
create table public.app_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);
alter table public.app_settings enable row level security;
create policy "app settings: read" on public.app_settings for select to authenticated using (true);
create policy "app settings: admin write" on public.app_settings for all to authenticated
  using (public.is_app_admin()) with check (public.is_app_admin());
insert into public.app_settings (key, value) values ('suggest_min_homes', '10'::jsonb);

-- 3. Suggestions: names only.
create or replace function public.suggest_key(p text)
returns text language sql immutable set search_path = '' as $$
  select left(lower(regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g')), 80)
$$;

create table public.product_suggestions (
  id                  uuid primary key default gen_random_uuid(),
  name_key            text not null unique check (length(name_key) between 2 and 80),
  display_name        text not null,
  -- new: not checked yet · match: same as an existing product · new_product: a real product we lack
  -- unsure: AI couldn't tell, admin decides · added: now a OneCart product · rejected: junk or not a product
  status              text not null default 'new'
                      check (status in ('new', 'match', 'new_product', 'unsure', 'added', 'rejected')),
  matched_product_id  uuid references public.products (id) on delete set null,
  ai_name             text,
  ai_category_id      uuid references public.categories (id) on delete set null,
  ai_unit             text,
  ai_usual_buy        numeric check (ai_usual_buy is null or ai_usual_buy > 0),
  ai_reason           text,
  checked_at          timestamptz,
  decided_by          text check (decided_by in ('ai', 'admin')),
  decided_at          timestamptz,
  created_at          timestamptz not null default now()
);
create index product_suggestions_status_idx on public.product_suggestions (status);
alter table public.product_suggestions enable row level security;
create policy "suggestions: admin read" on public.product_suggestions for select to authenticated using (public.is_app_admin());

create index inventory_items_own_name_idx on public.inventory_items (public.suggest_key(name)) where product_id is null;

-- New own items from homes that said yes become suggestions (name only).
create or replace function public.note_product_suggestion()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.product_id is not null then return new; end if;
  if tg_op = 'UPDATE' and public.suggest_key(new.name) = public.suggest_key(old.name) and old.product_id is null then
    return new;
  end if;
  if length(public.suggest_key(new.name)) < 2 then return new; end if;
  if not exists (select 1 from public.homes h where h.id = new.home_id and h.suggest_products is true and h.deleted_at is null) then
    return new;
  end if;
  insert into public.product_suggestions (name_key, display_name)
  values (public.suggest_key(new.name), left(btrim(regexp_replace(new.name, '\s+', ' ', 'g')), 80))
  on conflict (name_key) do nothing;
  return new;
end;
$$;
create trigger inventory_items_suggest
  after insert or update of name, product_id on public.inventory_items
  for each row execute function public.note_product_suggestion();

-- How many homes (that said yes) have this name as their own item.
create or replace function public.suggestion_home_count(p_key text)
returns integer language sql stable security definer set search_path = '' as $$
  select count(distinct i.home_id)::int
    from public.inventory_items i
    join public.homes h on h.id = i.home_id
   where i.product_id is null
     and public.suggest_key(i.name) = p_key
     and h.suggest_products is true
     and h.deleted_at is null
$$;

-- Admin or the server job (service role) only.
create or replace function public.can_manage_suggestions()
returns boolean language sql stable set search_path = '' as $$
  select public.is_app_admin() or coalesce((select auth.role()), '') = 'service_role'
$$;

-- List for the admin screen, busiest first.
create or replace function public.admin_list_suggestions(p_status text default null, p_limit int default 100)
returns table (
  id uuid, display_name text, status text, homes int, matched_product_id uuid, matched_product text,
  ai_name text, ai_category_id uuid, ai_category text, ai_unit text, ai_usual_buy numeric, ai_reason text,
  checked_at timestamptz, decided_by text, created_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_manage_suggestions() then raise exception 'Admins only' using errcode = '42501'; end if;
  return query
    select s.id, s.display_name, s.status, public.suggestion_home_count(s.name_key), s.matched_product_id,
           p.name || coalesce(' (' || p.variant || ')', ''), s.ai_name, s.ai_category_id, c.name, s.ai_unit,
           s.ai_usual_buy, s.ai_reason, s.checked_at, s.decided_by, s.created_at
      from public.product_suggestions s
      left join public.products p on p.id = s.matched_product_id
      left join public.categories c on c.id = s.ai_category_id
     where p_status is null or s.status = p_status
     order by public.suggestion_home_count(s.name_key) desc, s.created_at desc
     limit greatest(1, least(p_limit, 500));
end;
$$;

-- Link the opted-in homes' own items with this name to a product (skipped where the home already has it).
create or replace function public.link_suggestion_items(p_key text, p_product uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  update public.inventory_items i
     set product_id = p_product
    from public.homes h
   where h.id = i.home_id
     and h.suggest_products is true
     and i.product_id is null
     and public.suggest_key(i.name) = p_key
     and not exists (select 1 from public.inventory_items x where x.home_id = i.home_id and x.product_id = p_product);
  get diagnostics v = row_count;
  return v;
end;
$$;

-- "Same as": save the name as another name for the product, and link the items.
create or replace function public.resolve_suggestion_match(p_id uuid, p_product uuid, p_by text default 'admin')
returns integer language plpgsql security definer set search_path = '' as $$
declare s public.product_suggestions; v int;
begin
  if not public.can_manage_suggestions() then raise exception 'Admins only' using errcode = '42501'; end if;
  select * into s from public.product_suggestions where id = p_id for update;
  if not found then raise exception 'Suggestion not found'; end if;
  update public.products
     set keywords = case
           when keywords is null or btrim(keywords) = '' then s.display_name
           when position(lower(s.display_name) in lower(keywords)) > 0 then keywords
           else keywords || ', ' || s.display_name end
   where id = p_product;
  if not found then raise exception 'Product not found'; end if;
  v := public.link_suggestion_items(s.name_key, p_product);
  update public.product_suggestions
     set status = 'added', matched_product_id = p_product, decided_by = case when p_by = 'ai' then 'ai' else 'admin' end, decided_at = now()
   where id = p_id;
  return v;
end;
$$;

-- "Add as new product".
create or replace function public.resolve_suggestion_new(
  p_id uuid, p_name text, p_category uuid, p_unit text, p_usual_buy numeric default null, p_by text default 'admin'
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare s public.product_suggestions; v_product uuid;
begin
  if not public.can_manage_suggestions() then raise exception 'Admins only' using errcode = '42501'; end if;
  select * into s from public.product_suggestions where id = p_id for update;
  if not found then raise exception 'Suggestion not found'; end if;
  if length(btrim(coalesce(p_name, ''))) < 2 then raise exception 'Give the product a name'; end if;
  insert into public.products (category_id, name, unit, default_low, default_target, keywords, is_active)
  values (p_category, btrim(p_name), p_unit::public.unit_type,
          case when p_usual_buy is null then null else 0 end, p_usual_buy,
          case when lower(btrim(p_name)) = s.name_key then null else s.display_name end, true)
  returning id into v_product;
  perform public.link_suggestion_items(s.name_key, v_product);
  update public.product_suggestions
     set status = 'added', matched_product_id = v_product, decided_by = case when p_by = 'ai' then 'ai' else 'admin' end, decided_at = now()
   where id = p_id;
  return v_product;
end;
$$;

create or replace function public.reject_suggestion(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_manage_suggestions() then raise exception 'Admins only' using errcode = '42501'; end if;
  update public.product_suggestions set status = 'rejected', decided_by = 'admin', decided_at = now() where id = p_id;
end;
$$;

-- The AI check writes its verdict here (server job only).
create or replace function public.record_suggestion_check(
  p_id uuid, p_status text, p_product uuid, p_name text, p_category uuid, p_unit text, p_usual_buy numeric, p_reason text
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_manage_suggestions() then raise exception 'Admins only' using errcode = '42501'; end if;
  if p_status not in ('match', 'new_product', 'unsure', 'rejected') then raise exception 'Bad status'; end if;
  update public.product_suggestions
     set status = p_status, matched_product_id = p_product, ai_name = left(p_name, 80), ai_category_id = p_category,
         ai_unit = p_unit, ai_usual_buy = case when p_usual_buy > 0 then p_usual_buy end, ai_reason = left(p_reason, 300),
         checked_at = now(),
         decided_by = case when p_status = 'rejected' then 'ai' else decided_by end,
         decided_at = case when p_status = 'rejected' then now() else decided_at end
   where id = p_id and status in ('new', 'unsure');
end;
$$;

-- A home's answer to the one-time question (any member).
create or replace function public.set_home_suggest_products(p_home_id uuid, p_allow boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare was boolean;
begin
  if not public.is_home_member(p_home_id) then raise exception 'Not a member of this home' using errcode = '42501'; end if;
  select suggest_products into was from public.homes where id = p_home_id for update;
  update public.homes set suggest_products = p_allow where id = p_home_id;
  -- The first "yes" also covers the item that brought up the question (own items added in the last 10 minutes).
  -- Saying yes later, after a no, covers only items added from then on.
  if p_allow and was is null then
    insert into public.product_suggestions (name_key, display_name)
    select distinct on (public.suggest_key(i.name)) public.suggest_key(i.name), left(btrim(regexp_replace(i.name, '\s+', ' ', 'g')), 80)
      from public.inventory_items i
     where i.home_id = p_home_id and i.product_id is null and i.created_at > now() - interval '10 minutes'
       and length(public.suggest_key(i.name)) >= 2
    on conflict (name_key) do nothing;
  end if;
end;
$$;

revoke execute on function public.note_product_suggestion() from public, anon, authenticated;
revoke execute on function public.suggestion_home_count(text), public.link_suggestion_items(text, uuid) from public, anon, authenticated;
revoke execute on function public.admin_list_suggestions(text, int), public.resolve_suggestion_match(uuid, uuid, text),
  public.resolve_suggestion_new(uuid, text, uuid, text, numeric, text), public.reject_suggestion(uuid),
  public.record_suggestion_check(uuid, text, uuid, text, uuid, text, numeric, text),
  public.set_home_suggest_products(uuid, boolean), public.can_manage_suggestions() from public, anon;
grant execute on function public.admin_list_suggestions(text, int), public.resolve_suggestion_match(uuid, uuid, text),
  public.resolve_suggestion_new(uuid, text, uuid, text, numeric, text), public.reject_suggestion(uuid),
  public.record_suggestion_check(uuid, text, uuid, text, uuid, text, numeric, text),
  public.set_home_suggest_products(uuid, boolean), public.can_manage_suggestions() to authenticated, service_role;
grant execute on function public.suggestion_home_count(text), public.link_suggestion_items(text, uuid) to service_role;
grant select on public.product_suggestions, public.app_settings to service_role;

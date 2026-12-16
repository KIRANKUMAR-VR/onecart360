-- Bill scan (Dec 2026): a photo of a shop bill is read by an AI model and fills
-- in Record shopping. Photos are never stored. Two small tables:
--   bill_scans   - one row per scan, for the monthly limit per home
--   bill_aliases - "AMUL TZ MLK" means this home's "Milk", learnt from what
--                  the family confirms, so the next bill matches by itself

create table public.bill_scans (
  id          uuid primary key default gen_random_uuid(),
  home_id     uuid not null references public.homes (id) on delete cascade,
  user_id     uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index bill_scans_home_month on public.bill_scans (home_id, created_at desc);
create index bill_scans_user_idx on public.bill_scans (user_id);
alter table public.bill_scans enable row level security;
create policy "bill scans: members read" on public.bill_scans
  for select to authenticated using (public.is_home_member(home_id));

create table public.bill_aliases (
  home_id     uuid not null references public.homes (id) on delete cascade,
  bill_text   text not null check (length(bill_text) between 1 and 120),
  item_id     uuid not null references public.inventory_items (id) on delete cascade,
  updated_at  timestamptz not null default now(),
  primary key (home_id, bill_text)
);
create index bill_aliases_item_idx on public.bill_aliases (item_id);
alter table public.bill_aliases enable row level security;
create policy "bill aliases: members read" on public.bill_aliases
  for select to authenticated using (public.is_home_member(home_id));

-- Same key on both sides: lower case, single spaces, trimmed.
create or replace function public.bill_text_key(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(lower(regexp_replace(trim(coalesce(p, '')), '\s+', ' ', 'g')), 120);
$$;

-- Counts a scan against the home's monthly limit (calendar month, India time).
-- Returns the scan id; the server cancels it if the bill could not be read.
create or replace function public.start_bill_scan(p_home_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  monthly_limit constant int := 30;  -- per home per month
  used int;
  sid uuid;
begin
  if not public.is_home_member(p_home_id) then
    raise exception 'Home not found' using errcode = 'P0002';
  end if;
  select count(*) into used from public.bill_scans
   where home_id = p_home_id
     and created_at >= (date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata');
  if used >= monthly_limit then
    raise exception 'This home has used all % bill scans for this month. You can still add items by hand.', monthly_limit
      using errcode = 'P0001', hint = 'scan_limit';
  end if;
  insert into public.bill_scans (home_id, user_id) values (p_home_id, (select auth.uid()))
  returning id into sid;
  return sid;
end;
$$;

-- A scan that failed (unreadable photo, AI unavailable) doesn't count.
create or replace function public.cancel_bill_scan(p_scan_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.bill_scans
   where id = p_scan_id and user_id = (select auth.uid()) and created_at > now() - interval '10 minutes';
$$;

-- Scans left this month, for the screen.
create or replace function public.bill_scans_left(p_home_id uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.is_home_member(p_home_id) then greatest(0, 30 - (
    select count(*)::int from public.bill_scans
     where home_id = p_home_id
       and created_at >= (date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')))
  end;
$$;

-- Remember what the family confirmed: [{ "text": "AMUL TZ MLK", "item_id": "..." }, ...]
create or replace function public.remember_bill_aliases(p_home_id uuid, p_pairs jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved int;
begin
  if not public.is_home_member(p_home_id) then
    raise exception 'Home not found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_pairs) <> 'array' or jsonb_array_length(p_pairs) > 100 then
    raise exception 'Too many lines' using errcode = '22023';
  end if;
  insert into public.bill_aliases (home_id, bill_text, item_id, updated_at)
  select distinct on (public.bill_text_key(p ->> 'text'))
         p_home_id, public.bill_text_key(p ->> 'text'), i.id, now()
    from jsonb_array_elements(p_pairs) p
    join public.inventory_items i on i.id = (p ->> 'item_id')::uuid and i.home_id = p_home_id
   where length(public.bill_text_key(p ->> 'text')) > 0
  on conflict (home_id, bill_text) do update set item_id = excluded.item_id, updated_at = now();
  get diagnostics saved = row_count;
  return saved;
end;
$$;

revoke execute on function public.start_bill_scan(uuid) from public, anon;
revoke execute on function public.cancel_bill_scan(uuid) from public, anon;
revoke execute on function public.bill_scans_left(uuid) from public, anon;
revoke execute on function public.remember_bill_aliases(uuid, jsonb) from public, anon;
grant execute on function public.start_bill_scan(uuid) to authenticated;
grant execute on function public.cancel_bill_scan(uuid) to authenticated;
grant execute on function public.bill_scans_left(uuid) to authenticated;
grant execute on function public.remember_bill_aliases(uuid, jsonb) to authenticated;

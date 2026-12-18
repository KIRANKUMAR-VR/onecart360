-- Family photos on a home's items (Dec 2026). A family can keep up to 5 photos
-- of an item (the exact brand or pack they buy). Only active members of that
-- home can see them: the private bucket item-photos keeps files under <home_id>/, and
-- there are no public links. Stores and other homes never see them.

create table public.item_photos (
  id          uuid primary key default gen_random_uuid(),
  home_id     uuid not null references public.homes (id) on delete cascade,
  item_id     uuid not null references public.inventory_items (id) on delete cascade,
  path        text not null unique check (length(path) < 300),
  created_by  uuid references auth.users (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);
create index item_photos_item_idx on public.item_photos (item_id, created_at);
create index item_photos_home_idx on public.item_photos (home_id);

alter table public.item_photos enable row level security;

create policy "item photos: members read" on public.item_photos
  for select to authenticated
  using (public.is_home_member(home_id));

-- The photo's file must sit in this home's folder, and the item must belong to this home.
create policy "item photos: members add" on public.item_photos
  for insert to authenticated
  with check (
    public.is_home_member(home_id)
    and split_part(path, '/', 1) = home_id::text
    and exists (select 1 from public.inventory_items i where i.id = item_id and i.home_id = item_photos.home_id)
  );

create policy "item photos: members remove" on public.item_photos
  for delete to authenticated
  using (public.is_home_member(home_id));

-- At most 5 photos per item.
create or replace function public.limit_item_photos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.inventory_items where id = new.item_id for update;
  if (select count(*) from public.item_photos where item_id = new.item_id) >= 5 then
    raise exception 'An item can have up to 5 photos.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.limit_item_photos() from public, anon, authenticated;

create trigger item_photos_limit before insert on public.item_photos
  for each row execute function public.limit_item_photos();

-- Is this storage path inside a home the current user belongs to?
create or replace function public.can_use_home_photo(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  folder text := split_part(p_name, '/', 1);
begin
  if folder !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return public.is_home_member(folder::uuid);
end;
$$;
revoke execute on function public.can_use_home_photo(text) from public, anon;
grant execute on function public.can_use_home_photo(text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('item-photos', 'item-photos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "item photo files: members read" on storage.objects
  for select to authenticated
  using (bucket_id = 'item-photos' and public.can_use_home_photo(name));

create policy "item photo files: members add" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'item-photos' and public.can_use_home_photo(name));

create policy "item photo files: members remove" on storage.objects
  for delete to authenticated
  using (bucket_id = 'item-photos' and public.can_use_home_photo(name));

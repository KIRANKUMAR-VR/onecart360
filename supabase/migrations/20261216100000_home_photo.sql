-- Home photo (Dec 2026): the owner can add a photo for the home. Stored in a
-- private bucket at home-photos/<home_id>/<file>.jpg. Members can see it;
-- only the owner can add, change or remove it.

alter table public.homes
  add column photo_path text check (photo_path is null or (length(photo_path) < 200 and photo_path like id::text || '/%'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('home-photos', 'home-photos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- The home id is the first folder in the path; anything else is refused.
create or replace function public.home_photo_home_id(p_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(p_name, '/', 1)::uuid end;
$$;

-- is_home_owner(uuid) and is_home_member(uuid) already exist.

create policy "home photos: members read" on storage.objects
  for select to authenticated
  using (bucket_id = 'home-photos' and public.is_home_member(public.home_photo_home_id(name)));

create policy "home photos: owner adds" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'home-photos' and public.is_home_owner(public.home_photo_home_id(name)));

create policy "home photos: owner replaces" on storage.objects
  for update to authenticated
  using (bucket_id = 'home-photos' and public.is_home_owner(public.home_photo_home_id(name)))
  with check (bucket_id = 'home-photos' and public.is_home_owner(public.home_photo_home_id(name)));

create policy "home photos: owner removes" on storage.objects
  for delete to authenticated
  using (bucket_id = 'home-photos' and public.is_home_owner(public.home_photo_home_id(name)));

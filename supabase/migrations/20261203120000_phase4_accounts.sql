-- Phase 4: login by mobile number, delete / restore account.

-- ---------------------------------------------------------------------------
-- One account per mobile number (compared on the last 10 digits)
-- ---------------------------------------------------------------------------
create unique index if not exists profiles_mobile_uq
  on public.profiles (public.normalise_mobile(mobile))
  where mobile is not null and deleted_at is null;

-- Sign-up keeps working when the mobile number is already used by another
-- account: the new account is created without the number, which the person
-- can add (or correct) later in their Profile.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  m text := nullif(trim(coalesce(new.phone, new.raw_user_meta_data ->> 'phone')), '');
begin
  if m is not null and exists (
    select 1 from public.profiles
     where public.normalise_mobile(mobile) = public.normalise_mobile(m) and deleted_at is null
  ) then
    m := null;
  end if;
  insert into public.profiles (id, full_name, mobile, email)
  values (new.id, new.raw_user_meta_data ->> 'full_name', m, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

-- The email behind a mobile number, for signing in with mobile + password.
-- Only the server (service role) may call this, so emails are never exposed.
create or replace function public.email_for_mobile(p_mobile text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select u.email
    from public.profiles p
    join auth.users u on u.id = p.id
   where length(coalesce(public.normalise_mobile(p_mobile), '')) = 10
     and public.normalise_mobile(p.mobile) = public.normalise_mobile(p_mobile)
   order by p.deleted_at nulls first
   limit 1;
$$;
revoke execute on function public.email_for_mobile(text) from public, anon, authenticated;
grant execute on function public.email_for_mobile(text) to service_role;

-- ---------------------------------------------------------------------------
-- Delete my account (kept 30 days, then removed by the nightly clean-up)
-- - Homes I own with nobody else active in them are deleted with the account
--   (and restored with it).
-- - Homes I own that others use: ownership must be handed over first.
-- - Homes I am a member of: I leave them.
-- ---------------------------------------------------------------------------
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  shared text;
begin
  if me is null then
    raise exception 'Please log in first' using errcode = '42501';
  end if;

  select string_agg('"' || h.name || '"', ', ') into shared
    from public.homes h
   where h.owner_id = me and h.deleted_at is null
     and exists (select 1 from public.home_members m
                  where m.home_id = h.id and m.status = 'active' and m.user_id is distinct from me);
  if shared is not null then
    raise exception 'Make someone else the owner of % first (Family page), then delete your account.', shared
      using errcode = 'P0001';
  end if;

  update public.homes set deleted_at = now() where owner_id = me and deleted_at is null;

  update public.home_members set status = 'removed'
   where user_id = me and status = 'active'
     and home_id in (select id from public.homes where owner_id <> me);

  update public.profiles set deleted_at = now() where id = me;
end;
$$;

create or replace function public.restore_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  gone timestamptz;
begin
  select deleted_at into gone from public.profiles where id = me;
  if gone is null then
    return;
  end if;
  if gone < now() - interval '30 days' then
    raise exception 'This account can no longer be restored' using errcode = 'P0001';
  end if;
  -- The mobile number may have been taken meanwhile: keep the account, drop the number.
  if exists (
    select 1 from public.profiles o, public.profiles p
     where p.id = me and o.id <> me and o.deleted_at is null and p.mobile is not null
       and public.normalise_mobile(o.mobile) = public.normalise_mobile(p.mobile)
  ) then
    update public.profiles set mobile = null where id = me;
  end if;
  update public.profiles set deleted_at = null where id = me;
  -- Homes that were deleted together with the account come back too.
  update public.homes set deleted_at = null
   where owner_id = me and deleted_at >= gone - interval '1 minute';
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
revoke execute on function public.restore_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.restore_my_account() to authenticated;

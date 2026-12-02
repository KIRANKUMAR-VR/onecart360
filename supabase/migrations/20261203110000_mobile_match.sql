-- Match mobile numbers however they were typed.
-- "+91 98765 43210", "098765-43210" and "9876543210" are the same number:
-- compare digits only, using the last 10 digits.

create or replace function public.normalise_mobile(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10), '');
$$;

-- One person per mobile number in a home, whatever the formatting.
drop index if exists public.home_members_mobile_uq;
create unique index home_members_mobile_uq on public.home_members (home_id, public.normalise_mobile(mobile))
  where mobile is not null and status <> 'removed';

create or replace function public.accept_invite(p_token uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.home_invites%rowtype;
  mem public.home_members%rowtype;
  u   record;
  member_mobile text;
begin
  select * into inv from public.home_invites where token = p_token for update;
  if inv.id is null or inv.used_at is not null or inv.cancelled_at is not null or inv.expires_at < now() then
    raise exception 'This invite link is no longer valid' using errcode = 'P0001';
  end if;

  select * into mem from public.home_members where id = inv.member_id for update;
  select au.email, au.phone, p.mobile, au.raw_user_meta_data ->> 'phone' as meta_phone into u
    from auth.users au left join public.profiles p on p.id = au.id
   where au.id = (select auth.uid());

  member_mobile := public.normalise_mobile(mem.mobile);

  if not (
       (mem.email is not null and lower(trim(mem.email)) = lower(trim(u.email)))
    or (member_mobile is not null and member_mobile in (
          public.normalise_mobile(u.phone),
          public.normalise_mobile(u.mobile),
          public.normalise_mobile(u.meta_phone)))
  ) then
    raise exception 'This invite is for a different email or mobile number. Sign in with the email your family registered, or add the registered mobile number in your Profile and open the link again.'
      using errcode = '42501';
  end if;

  update public.home_members set user_id = (select auth.uid()), status = 'active' where id = mem.id;
  update public.home_invites set used_at = now() where id = inv.id;
  perform public.log_activity(mem.home_id, 'member_joined', null, jsonb_build_object('name', mem.name));
  return mem.home_id;
end;
$$;

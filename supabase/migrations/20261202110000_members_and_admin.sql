-- Phase 2 helpers: invites, leaving, ownership transfer, admin report.

-- Owner creates a fresh invite link for a member; older unused links are cancelled.
create or replace function public.create_invite(p_member_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  mem public.home_members%rowtype;
  tok uuid;
begin
  select * into mem from public.home_members where id = p_member_id;
  if mem.id is null or not public.is_home_owner(mem.home_id) then
    raise exception 'Member not found' using errcode = 'P0002';
  end if;
  if mem.status not in ('invited', 'no_app') then
    raise exception 'This member has already joined' using errcode = '22023';
  end if;
  if mem.email is null and mem.mobile is null then
    raise exception 'Add an email or mobile number before inviting' using errcode = '22023';
  end if;

  update public.home_invites set cancelled_at = now()
   where member_id = mem.id and used_at is null and cancelled_at is null;
  update public.home_members set status = 'invited' where id = mem.id;
  insert into public.home_invites (member_id, created_by) values (mem.id, (select auth.uid()))
  returning token into tok;
  return tok;
end;
$$;

-- Invite details shown before accepting (home name, who it is for), for a signed-in user.
create or replace function public.get_invite(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'home_name', h.name,
           'member_name', m.name,
           'valid', i.used_at is null and i.cancelled_at is null and i.expires_at > now())
    from public.home_invites i
    join public.home_members m on m.id = i.member_id
    join public.homes h on h.id = m.home_id
   where i.token = p_token and h.deleted_at is null;
$$;

-- A member (not the owner) leaves a home. Their items stay.
create or replace function public.leave_home(p_home_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.is_home_owner(p_home_id) then
    raise exception 'Transfer ownership before leaving this home' using errcode = '22023';
  end if;
  update public.home_members set status = 'removed'
   where home_id = p_home_id and user_id = (select auth.uid());
end;
$$;

-- Owner hands the home to another active member.
create or replace function public.transfer_ownership(p_home_id uuid, p_member_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  mem public.home_members%rowtype;
begin
  if not public.is_home_owner(p_home_id) then
    raise exception 'Only the owner can transfer this home' using errcode = '42501';
  end if;
  select * into mem from public.home_members
   where id = p_member_id and home_id = p_home_id and status = 'active' and user_id is not null;
  if mem.id is null then
    raise exception 'Choose an active member who uses the app' using errcode = '22023';
  end if;
  update public.homes set owner_id = mem.user_id where id = p_home_id;
  update public.home_members set can_place_orders = true where id = mem.id;
  perform public.log_activity(p_home_id, 'owner_changed', null, jsonb_build_object('to', mem.name));
end;
$$;

-- Admin: most common free-text item names (not linked to a product), names and counts only.
create or replace function public.admin_free_text_report(p_limit int default 50)
returns table (item_name text, homes bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_app_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  return query
    select lower(trim(i.name)) as item_name, count(distinct i.home_id) as homes
      from public.inventory_items i
     where i.product_id is null
     group by 1
     order by 2 desc, 1
     limit p_limit;
end;
$$;

revoke execute on function public.create_invite(uuid)              from public, anon;
revoke execute on function public.get_invite(uuid)                 from public, anon;
revoke execute on function public.leave_home(uuid)                 from public, anon;
revoke execute on function public.transfer_ownership(uuid, uuid)   from public, anon;
revoke execute on function public.admin_free_text_report(int)      from public, anon;
grant execute on function public.create_invite(uuid)               to authenticated;
grant execute on function public.get_invite(uuid)                  to authenticated;
grant execute on function public.leave_home(uuid)                  to authenticated;
grant execute on function public.transfer_ownership(uuid, uuid)    to authenticated;
grant execute on function public.admin_free_text_report(int)       to authenticated;

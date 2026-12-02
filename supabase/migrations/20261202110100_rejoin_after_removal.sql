-- A member who was removed can be invited and join again.
drop index public.home_members_user_uq;
create unique index home_members_user_uq on public.home_members (home_id, user_id)
  where user_id is not null and status <> 'removed';

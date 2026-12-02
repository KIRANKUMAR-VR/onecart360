-- Row-level security: a user reaches a home's rows only as an active member.
-- Owner-only and "can place orders" rules follow the requirements doc.

alter table public.profiles        enable row level security;
alter table public.app_admins      enable row level security;
alter table public.homes           enable row level security;
alter table public.home_members    enable row level security;
alter table public.home_invites    enable row level security;
alter table public.categories      enable row level security;
alter table public.products        enable row level security;
alter table public.inventory_items enable row level security;
alter table public.recurring_rules enable row level security;
alter table public.cart_items      enable row level security;
alter table public.stores          enable row level security;
alter table public.purchases       enable row level security;
alter table public.purchase_lines  enable row level security;
alter table public.cart_shares     enable row level security;
alter table public.activity_log    enable row level security;

-- profiles: own row only
create policy "profiles: read own"   on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "profiles: update own" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- app_admins: a user can see whether they are an admin
create policy "app_admins: read own" on public.app_admins for select to authenticated using (user_id = (select auth.uid()));

-- homes
create policy "homes: members read" on public.homes for select to authenticated
  using (public.is_home_member(id) or owner_id = (select auth.uid()));  -- owner also sees a deleted home to restore it
create policy "homes: create own" on public.homes for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "homes: owner updates" on public.homes for update to authenticated
  using (owner_id = (select auth.uid())) with check (public.is_home_owner(id));
-- No delete policy: homes are soft-deleted (deleted_at) and purged after 30 days.

-- home_members
create policy "members: members read" on public.home_members for select to authenticated
  using (public.is_home_member(home_id));
create policy "members: owner adds" on public.home_members for insert to authenticated
  with check (public.is_home_owner(home_id));
create policy "members: owner updates" on public.home_members for update to authenticated
  using (public.is_home_owner(home_id)) with check (public.is_home_owner(home_id));
create policy "members: owner deletes" on public.home_members for delete to authenticated
  using (public.is_home_owner(home_id) and user_id is distinct from (select auth.uid()));

-- home_invites: owner only (accepting goes through accept_invite())
create policy "invites: owner reads" on public.home_invites for select to authenticated
  using (exists (select 1 from public.home_members m where m.id = member_id and public.is_home_owner(m.home_id)));
create policy "invites: owner creates" on public.home_invites for insert to authenticated
  with check (exists (select 1 from public.home_members m where m.id = member_id and public.is_home_owner(m.home_id)));
create policy "invites: owner updates" on public.home_invites for update to authenticated
  using (exists (select 1 from public.home_members m where m.id = member_id and public.is_home_owner(m.home_id)));

-- categories: templates readable by all signed-in users; custom ones by home members
create policy "categories: read" on public.categories for select to authenticated
  using (home_id is null or public.is_home_member(home_id));
create policy "categories: members add custom" on public.categories for insert to authenticated
  with check ((home_id is not null and public.is_home_member(home_id)) or (home_id is null and public.is_app_admin()));
create policy "categories: members edit custom" on public.categories for update to authenticated
  using ((home_id is not null and public.is_home_member(home_id)) or (home_id is null and public.is_app_admin()));
create policy "categories: members delete custom" on public.categories for delete to authenticated
  using ((home_id is not null and public.is_home_member(home_id)) or (home_id is null and public.is_app_admin()));

-- products: active products readable by everyone (type-ahead); admins manage
create policy "products: read active" on public.products for select to anon, authenticated
  using (is_active or public.is_app_admin());
create policy "products: admin insert" on public.products for insert to authenticated with check (public.is_app_admin());
create policy "products: admin update" on public.products for update to authenticated using (public.is_app_admin());
create policy "products: admin delete" on public.products for delete to authenticated using (public.is_app_admin());

-- inventory_items, cart_items, stores, purchases: any active member
create policy "inventory: members all" on public.inventory_items for all to authenticated
  using (public.is_home_member(home_id)) with check (public.is_home_member(home_id));
create policy "cart: members all" on public.cart_items for all to authenticated
  using (public.is_home_member(home_id)) with check (public.is_home_member(home_id));
create policy "stores: members all" on public.stores for all to authenticated
  using (public.is_home_member(home_id)) with check (public.is_home_member(home_id));
create policy "purchases: members all" on public.purchases for all to authenticated
  using (public.is_home_member(home_id)) with check (public.is_home_member(home_id));

create policy "recurring: members all" on public.recurring_rules for all to authenticated
  using (exists (select 1 from public.inventory_items i where i.id = item_id and public.is_home_member(i.home_id)))
  with check (exists (select 1 from public.inventory_items i where i.id = item_id and public.is_home_member(i.home_id)));

create policy "purchase_lines: members all" on public.purchase_lines for all to authenticated
  using (exists (select 1 from public.purchases p where p.id = purchase_id and public.is_home_member(p.home_id)))
  with check (exists (select 1 from public.purchases p where p.id = purchase_id and public.is_home_member(p.home_id)));

-- cart_shares: members read; only "can place orders" creates or revokes
create policy "shares: members read" on public.cart_shares for select to authenticated
  using (public.is_home_member(home_id));
create policy "shares: orderers create" on public.cart_shares for insert to authenticated
  with check (public.is_home_member(home_id) and public.can_place_orders(home_id));
create policy "shares: orderers revoke" on public.cart_shares for update to authenticated
  using (public.can_place_orders(home_id)) with check (public.can_place_orders(home_id));

-- activity_log: members read; written only by database functions
create policy "activity: members read" on public.activity_log for select to authenticated
  using (public.is_home_member(home_id));

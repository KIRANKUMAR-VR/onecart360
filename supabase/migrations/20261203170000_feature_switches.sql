-- App-wide on/off switches, changed by app admins (Admin › Switches).
create table public.app_features (
  key         text primary key,
  label       text not null,
  description text,
  enabled     boolean not null default false,
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now()
);

create trigger app_features_updated_at before update on public.app_features
  for each row execute function public.set_updated_at();

alter table public.app_features enable row level security;

create policy "app features: signed-in users read" on public.app_features for select to authenticated
  using (true);
create policy "app features: admins change" on public.app_features for update to authenticated
  using (public.is_app_admin()) with check (public.is_app_admin());

insert into public.app_features (key, label, description, enabled) values
  ('cart_share', 'Share the cart on WhatsApp',
   'Copy and WhatsApp buttons on the cart page. Off keeps orders inside OneCart360 (Send to stores).', false),
  ('store_invite', 'Invite stores on WhatsApp',
   'Invite buttons on Stores near you. Off means only stores you bring in can join.', false);

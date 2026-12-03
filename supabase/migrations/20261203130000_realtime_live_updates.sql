-- Live updates: family phones hear about stock, cart and regular-item changes.
-- Row level security still decides which rows each person receives.
alter publication supabase_realtime add table public.inventory_items, public.cart_items, public.recurring_rules;

-- Signed-out visitors may only read active products and a shared cart by token.
revoke execute on function public.accept_invite(uuid)                              from public, anon;
revoke execute on function public.adjust_item_quantity(uuid, numeric)              from public, anon;
revoke execute on function public.set_item_quantity(uuid, numeric)                 from public, anon;
revoke execute on function public.record_purchase(uuid, jsonb, uuid, date, numeric) from public, anon;
revoke execute on function public.delete_home(uuid)                                from public, anon;
revoke execute on function public.restore_home(uuid)                               from public, anon;
revoke execute on function public.is_home_member(uuid)                             from public, anon;
revoke execute on function public.is_home_owner(uuid)                              from public, anon;
revoke execute on function public.can_place_orders(uuid)                           from public, anon;
revoke execute on function public.is_app_admin()                                   from public, anon;

grant execute on function public.accept_invite(uuid)                              to authenticated;
grant execute on function public.adjust_item_quantity(uuid, numeric)              to authenticated;
grant execute on function public.set_item_quantity(uuid, numeric)                 to authenticated;
grant execute on function public.record_purchase(uuid, jsonb, uuid, date, numeric) to authenticated;
grant execute on function public.delete_home(uuid)                                to authenticated;
grant execute on function public.restore_home(uuid)                               to authenticated;
grant execute on function public.is_home_member(uuid)                             to authenticated;
grant execute on function public.is_home_owner(uuid)                              to authenticated;
grant execute on function public.can_place_orders(uuid)                           to authenticated;
grant execute on function public.is_app_admin()                                   to authenticated;

-- Products: anon reads active ones without calling the admin check.
drop policy "products: read active" on public.products;
create policy "products: anon reads active" on public.products for select to anon using (is_active);
create policy "products: signed-in read" on public.products for select to authenticated
  using (is_active or public.is_app_admin());

-- Indexes for lookups the app makes.
create index cart_items_item_idx          on public.cart_items (item_id);
create index inventory_items_product_idx  on public.inventory_items (product_id);
create index inventory_items_category_idx on public.inventory_items (category_id);
create index purchase_lines_item_idx      on public.purchase_lines (item_id);
create index purchases_store_idx          on public.purchases (store_id);
create index cart_shares_store_idx        on public.cart_shares (store_id);

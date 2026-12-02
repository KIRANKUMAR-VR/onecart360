-- Template category names are public reference data, like active products.
create policy "categories: anon reads templates" on public.categories for select to anon
  using (home_id is null);

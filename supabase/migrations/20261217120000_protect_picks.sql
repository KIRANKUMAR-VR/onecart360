-- OneCart picks keep their name, category and unit (17 Dec 2026). A home item
-- linked to a OneCart pick can't be renamed, recategorised, given another unit
-- or unlinked, except by an app admin or by the database itself. A category
-- that was empty may still be filled in. The family's own items (no pick) stay
-- editable.

create or replace function public.inventory_items_protect_pick()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.product_id is null or (select auth.uid()) is null or public.is_app_admin() then
    return new;
  end if;
  if new.product_id is distinct from old.product_id
     or new.name is distinct from old.name
     or new.variant is distinct from old.variant
     or new.unit is distinct from old.unit
     or (old.category_id is not null and new.category_id is distinct from old.category_id) then
    raise exception 'Items from OneCart picks can''t be renamed or changed.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.inventory_items_protect_pick() from public, anon, authenticated;

drop trigger if exists inventory_items_protect_pick on public.inventory_items;
create trigger inventory_items_protect_pick
  before update on public.inventory_items
  for each row execute function public.inventory_items_protect_pick();

-- Items typed by name (store orders, bill scan, Record shopping, cart) came in
-- with no category and no link to OneCart picks, so they showed
-- "Uncategorized" and a generic picture. Link them by name, now and for new items.

-- "Capsicum (Green)", "Capsicum · Green", "capsicum green" and plain "Capsicum"
-- all find the OneCart pick. A plain name prefers the product with no variant.
create or replace function public.match_product(p_name text)
returns uuid
language sql
stable
set search_path = ''
as $$
  with k as (
    select lower(regexp_replace(trim(coalesce(p_name, '')), '[^[:alnum:]]+', ' ', 'g')) as key
  )
  select p.id
    from public.products p, k
   where p.is_active
     and k.key <> ''
     and (
       lower(trim(regexp_replace(p.name || ' ' || coalesce(p.variant, ''), '[^[:alnum:]]+', ' ', 'g'))) = trim(k.key)
       or lower(trim(regexp_replace(p.name, '[^[:alnum:]]+', ' ', 'g'))) = trim(k.key)
     )
   order by (lower(trim(regexp_replace(p.name || ' ' || coalesce(p.variant, ''), '[^[:alnum:]]+', ' ', 'g'))) = trim(k.key)) desc,
            (p.variant is null) desc,
            p.name, p.variant
   limit 1;
$$;

-- New items: fill in the product link and category when they're missing.
create or replace function public.inventory_items_link_product()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  pid uuid;
begin
  if new.product_id is null then
    pid := public.match_product(case when new.variant is null then new.name else new.name || ' ' || new.variant end);
    if pid is not null then
      new.product_id := pid;
    end if;
  end if;
  if new.category_id is null and new.product_id is not null then
    select category_id into new.category_id from public.products where id = new.product_id;
  end if;
  return new;
end;
$$;

create trigger inventory_items_link_product
  before insert on public.inventory_items
  for each row execute function public.inventory_items_link_product();

-- Existing items.
update public.inventory_items i
   set product_id = coalesce(i.product_id, m.pid)
  from (select id, public.match_product(case when variant is null then name else name || ' ' || variant end) as pid
          from public.inventory_items where product_id is null) m
 where i.id = m.id and m.pid is not null;

update public.inventory_items i
   set category_id = p.category_id
  from public.products p
 where i.category_id is null and i.product_id = p.id;

-- Pictures that were only close matches: use the category picture instead.
update public.products set image_url = null
 where name in ('Guava', 'Cauliflower', 'Raisins', 'Memory card', 'Pen drive', 'ORS', 'Antiseptic Liquid', 'Remote control')
    or (name = 'Brinjal' and variant = 'Green');

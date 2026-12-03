-- Not only groceries: families can keep anything at home in OneCart360 —
-- gadgets, stationery, utensils, tools, clothes, toys and so on.

-- Units for non-food things.
alter domain public.unit_type drop constraint unit_type_check;
alter domain public.unit_type add constraint unit_type_check
  check (value = any (array['kg', 'g', 'L', 'ml', 'pcs', 'pack', 'dozen', 'bunch', 'pair', 'box', 'set']));

insert into public.categories (name, sort_order, home_id) values
  ('Electronics & Gadgets', 190, null),
  ('Stationery & Office',   200, null),
  ('Kitchenware & Utensils', 210, null),
  ('Tools & Hardware',      220, null),
  ('Clothing & Footwear',   230, null),
  ('Toys, Books & Games',   240, null);

insert into public.products (category_id, name, variant, unit, default_low, default_target, keywords)
select c.id, p.name, p.variant, p.unit, p.low, p.target, p.keywords
  from (values
    ('Electronics & Gadgets', 'Button cell', 'CR2032', 'pcs', 1, 4, 'battery coin cell watch'),
    ('Electronics & Gadgets', 'LED bulb', '9W', 'pcs', 1, 3, 'light lamp'),
    ('Electronics & Gadgets', 'Tube light', 'LED', 'pcs', 0, 1, 'light batten'),
    ('Electronics & Gadgets', 'Phone charger', null, 'pcs', 0, 1, 'mobile adapter'),
    ('Electronics & Gadgets', 'USB cable', 'Type-C', 'pcs', 0, 2, 'charging cable data'),
    ('Electronics & Gadgets', 'Earphones', null, 'pcs', 0, 1, 'headphones earbuds'),
    ('Electronics & Gadgets', 'Power bank', null, 'pcs', 0, 1, 'battery pack'),
    ('Electronics & Gadgets', 'Extension board', null, 'pcs', 0, 1, 'power strip spike guard socket'),
    ('Electronics & Gadgets', 'Torch', null, 'pcs', 0, 1, 'flashlight emergency light'),
    ('Electronics & Gadgets', 'Remote control', null, 'pcs', 0, 1, 'tv ac remote'),
    ('Electronics & Gadgets', 'Memory card', null, 'pcs', 0, 1, 'sd card storage'),
    ('Electronics & Gadgets', 'Pen drive', null, 'pcs', 0, 1, 'usb drive flash drive'),
    ('Stationery & Office', 'Ball pen', null, 'pcs', 2, 10, 'pens'),
    ('Stationery & Office', 'Pencil', null, 'pcs', 2, 10, 'pencils'),
    ('Stationery & Office', 'Eraser', null, 'pcs', 1, 4, 'rubber'),
    ('Stationery & Office', 'Sharpener', null, 'pcs', 1, 3, null),
    ('Stationery & Office', 'Notebook', null, 'pcs', 1, 5, 'note book long book'),
    ('Stationery & Office', 'A4 paper', null, 'pack', 0, 1, 'printer paper sheets'),
    ('Stationery & Office', 'Glue stick', null, 'pcs', 0, 2, 'fevistick gum'),
    ('Stationery & Office', 'Cello tape', null, 'pcs', 0, 2, 'sellotape tape'),
    ('Stationery & Office', 'Scissors', null, 'pcs', 0, 1, null),
    ('Stationery & Office', 'Stapler pins', null, 'box', 0, 2, 'staples'),
    ('Stationery & Office', 'Printer ink', null, 'pcs', 0, 1, 'cartridge toner'),
    ('Kitchenware & Utensils', 'Cling film', null, 'pcs', 0, 1, 'wrap'),
    ('Kitchenware & Utensils', 'Butter paper', null, 'pcs', 0, 1, 'baking paper'),
    ('Kitchenware & Utensils', 'Zip lock bags', null, 'pack', 0, 1, 'storage bags'),
    ('Kitchenware & Utensils', 'Gas lighter', null, 'pcs', 0, 1, 'stove lighter'),
    ('Kitchenware & Utensils', 'Storage containers', null, 'set', 0, 1, 'boxes dabba'),
    ('Kitchenware & Utensils', 'Water bottle', null, 'pcs', 0, 2, 'bottle'),
    ('Kitchenware & Utensils', 'Lunch box', null, 'pcs', 0, 1, 'tiffin'),
    ('Kitchenware & Utensils', 'Pressure cooker gasket', null, 'pcs', 0, 1, 'rubber ring'),
    ('Tools & Hardware', 'Screwdriver set', null, 'set', 0, 1, 'tools'),
    ('Tools & Hardware', 'Hammer', null, 'pcs', 0, 1, 'tools'),
    ('Tools & Hardware', 'Nails', null, 'box', 0, 1, 'hardware'),
    ('Tools & Hardware', 'Screws', null, 'box', 0, 1, 'hardware'),
    ('Tools & Hardware', 'Insulation tape', null, 'pcs', 0, 2, 'electrical tape'),
    ('Tools & Hardware', 'Superglue', null, 'pcs', 0, 1, 'feviquick glue'),
    ('Tools & Hardware', 'Wall hooks', null, 'pack', 0, 1, 'adhesive hooks'),
    ('Tools & Hardware', 'Padlock', null, 'pcs', 0, 1, 'lock'),
    ('Tools & Hardware', 'Fuse wire', null, 'pcs', 0, 1, 'electrical'),
    ('Clothing & Footwear', 'Socks', null, 'pair', 1, 5, 'clothes'),
    ('Clothing & Footwear', 'Innerwear', null, 'pcs', 2, 6, 'vest briefs'),
    ('Clothing & Footwear', 'Handkerchief', null, 'pcs', 2, 6, 'kerchief'),
    ('Clothing & Footwear', 'Slippers', null, 'pair', 0, 1, 'chappal footwear'),
    ('Clothing & Footwear', 'Shoe polish', null, 'pcs', 0, 1, 'cherry blossom'),
    ('Clothing & Footwear', 'Umbrella', null, 'pcs', 0, 1, 'rain'),
    ('Clothing & Footwear', 'Raincoat', null, 'pcs', 0, 1, 'rain'),
    ('Toys, Books & Games', 'Board game', null, 'pcs', 0, 1, 'carrom ludo chess'),
    ('Toys, Books & Games', 'Playing cards', null, 'pack', 0, 1, 'cards'),
    ('Toys, Books & Games', 'Colouring book', null, 'pcs', 0, 1, 'kids drawing'),
    ('Toys, Books & Games', 'Crayons', null, 'box', 0, 1, 'colours kids'),
    ('Toys, Books & Games', 'Story book', null, 'pcs', 0, 1, 'books kids'),
    ('Toys, Books & Games', 'Ball', null, 'pcs', 0, 1, 'cricket football toy')
  ) as p(cat, name, variant, unit, low, target, keywords)
  join public.categories c on c.name = p.cat and c.home_id is null;

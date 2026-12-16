-- Product photos (Dec 2026): every OneCart pick gets its own realistic photo,
-- made with an AI image model, 192px WebP in public/products/photo/<product id>.webp.
-- Pictures an admin uploaded later (https://...) are kept.
update public.products
   set image_url = '/products/photo/' || id || '.webp'
 where image_url is null or image_url like '/products/%';

-- Redesign (Dec 2026), Phase 2b: the one category list (B10), replacing the
-- hard-coded storefront groups. Data only: adds rows and fills the new
-- products.category_id. The old products.category text is left as it is, so
-- the code on main keeps working. Safe to run twice.

-- Top-level categories, in the order buyers see them.
INSERT INTO "categories" ("id", "name", "slug", "position", "search_words", "updated_at") VALUES
  (gen_random_uuid(), 'Electronics', 'electronics', 0, ARRAY['electronic','electrical','gadgets','tech']::text[], NOW()),
  (gen_random_uuid(), 'Fashion', 'fashion', 1, ARRAY['clothes','clothing','wear']::text[], NOW()),
  (gen_random_uuid(), 'Home and kitchen', 'home-and-kitchen', 2, ARRAY['home','kitchen','household']::text[], NOW()),
  (gen_random_uuid(), 'Beauty and health', 'beauty-and-health', 3, ARRAY['beauty','health']::text[], NOW()),
  (gen_random_uuid(), 'Food and groceries', 'food-and-groceries', 4, ARRAY['food','groceries']::text[], NOW()),
  (gen_random_uuid(), 'Sports and outdoor', 'sports-and-outdoor', 5, ARRAY['sports','outdoor']::text[], NOW()),
  (gen_random_uuid(), 'Books and stationery', 'books-and-stationery', 6, ARRAY['books','stationery']::text[], NOW()),
  (gen_random_uuid(), 'Car parts and accessories', 'car-parts', 7, ARRAY['auto & parts','auto parts','car']::text[], NOW()),
  (gen_random_uuid(), 'Services', 'services', 8, ARRAY['service']::text[], NOW()),
  (gen_random_uuid(), 'Other', 'other', 9, ARRAY[]::text[], NOW())
ON CONFLICT ("slug") DO NOTHING;

-- Subcategories, linked to their parent by slug.
INSERT INTO "categories" ("id", "name", "slug", "parent_id", "position", "search_words", "updated_at")
SELECT gen_random_uuid(), v.name, v.slug, p."id", v.position, v.words, NOW()
FROM (VALUES
  ('Phones', 'phones', 0, ARRAY['mobile phones','smartphone','cellphone','tablet']::text[]),
  ('Laptops and computers', 'laptops', 1, ARRAY['laptop','computer','pc','pc gaming','office']::text[]),
  ('Power and charging', 'power-and-charging', 2, ARRAY['power bank','charger','solar','battery']::text[]),
  ('Cameras', 'cameras', 3, ARRAY['camera','webcam','cctv']::text[]),
  ('Audio', 'audio', 4, ARRAY['earphones','headphones','speaker']::text[]),
  ('TV and home electrical', 'tv-and-electrical', 5, ARRAY['tv','television','electrical']::text[]),
  ('Gaming', 'gaming', 6, ARRAY['consoles','games','playstation']::text[]),
  ('Accessories', 'electronics-accessories', 7, ARRAY['accessories','phone cover','cable']::text[])
) AS v(name, slug, position, words)
JOIN "categories" p ON p."slug" = 'electronics'
ON CONFLICT ("slug") DO NOTHING;

INSERT INTO "categories" ("id", "name", "slug", "parent_id", "position", "search_words", "updated_at")
SELECT gen_random_uuid(), v.name, v.slug, p."id", v.position, v.words, NOW()
FROM (VALUES
  ('Men''s clothing', 'mens-clothing', 0, ARRAY['men''s wear','mens wear','suits']::text[]),
  ('Women''s clothing', 'womens-clothing', 1, ARRAY['women''s wear','womens wear','dresses']::text[]),
  ('Children''s clothing', 'childrens-clothing', 2, ARRAY['children clothing','kids','school uniform']::text[]),
  ('Shoes', 'shoes', 3, ARRAY['shoe','sneakers','footwear']::text[]),
  ('Bags', 'bags', 4, ARRAY['bag','backpack','handbag']::text[]),
  ('Jewellery and watches', 'jewellery-and-watches', 5, ARRAY['jewelry','watch','earrings']::text[]),
  ('Chitenge and fabric', 'chitenge-and-fabric', 6, ARRAY['chitenge','fabric','material']::text[])
) AS v(name, slug, position, words)
JOIN "categories" p ON p."slug" = 'fashion'
ON CONFLICT ("slug") DO NOTHING;

INSERT INTO "categories" ("id", "name", "slug", "parent_id", "position", "search_words", "updated_at")
SELECT gen_random_uuid(), v.name, v.slug, p."id", v.position, v.words, NOW()
FROM (VALUES
  ('Furniture', 'furniture', 0, ARRAY['living room','bedroom','dining','sofa']::text[]),
  ('Kitchen and dining', 'kitchen-and-dining', 1, ARRAY['pots','plates','utensils']::text[]),
  ('Appliances', 'appliances', 2, ARRAY['fridge','stove','blender']::text[]),
  ('Bedding', 'bedding', 3, ARRAY['blankets','sheets','duvet']::text[]),
  ('Decor', 'decor', 4, ARRAY['frames','curtains']::text[])
) AS v(name, slug, position, words)
JOIN "categories" p ON p."slug" = 'home-and-kitchen'
ON CONFLICT ("slug") DO NOTHING;

INSERT INTO "categories" ("id", "name", "slug", "parent_id", "position", "search_words", "updated_at")
SELECT gen_random_uuid(), v.name, v.slug, p."id", v.position, v.words, NOW()
FROM (VALUES
  ('Skincare', 'skincare', 0, ARRAY['skin care','lotion']::text[]),
  ('Hair care', 'hair-care', 1, ARRAY['haircare','wigs','braids']::text[]),
  ('Cosmetics', 'cosmetics', 2, ARRAY['makeup','perfume']::text[]),
  ('Medicine and wellness', 'medicine-and-wellness', 3, ARRAY['medicine','vitamins','wellness','nutrition']::text[])
) AS v(name, slug, position, words)
JOIN "categories" p ON p."slug" = 'beauty-and-health'
ON CONFLICT ("slug") DO NOTHING;

INSERT INTO "categories" ("id", "name", "slug", "parent_id", "position", "search_words", "updated_at")
SELECT gen_random_uuid(), v.name, v.slug, p."id", v.position, v.words, NOW()
FROM (VALUES
  ('Fresh produce', 'fresh-produce', 0, ARRAY['vegetables','fruit']::text[]),
  ('Fish and meat', 'fish-and-meat', 1, ARRAY['kapenta','fish','meat','chicken']::text[]),
  ('Groceries', 'groceries', 2, ARRAY['mealie meal','rice','cooking oil']::text[]),
  ('Drinks', 'drinks', 3, ARRAY['juice','water','soft drinks']::text[])
) AS v(name, slug, position, words)
JOIN "categories" p ON p."slug" = 'food-and-groceries'
ON CONFLICT ("slug") DO NOTHING;

INSERT INTO "categories" ("id", "name", "slug", "parent_id", "position", "search_words", "updated_at")
SELECT gen_random_uuid(), v.name, v.slug, p."id", v.position, v.words, NOW()
FROM (VALUES
  ('Fitness', 'fitness', 0, ARRAY['gym equipment','gym']::text[]),
  ('Sportswear', 'sportswear', 1, ARRAY['jersey','football jersey']::text[]),
  ('Outdoor', 'outdoor', 2, ARRAY['camping']::text[])
) AS v(name, slug, position, words)
JOIN "categories" p ON p."slug" = 'sports-and-outdoor'
ON CONFLICT ("slug") DO NOTHING;

INSERT INTO "categories" ("id", "name", "slug", "parent_id", "position", "search_words", "updated_at")
SELECT gen_random_uuid(), v.name, v.slug, p."id", v.position, v.words, NOW()
FROM (VALUES
  ('Books', 'books', 0, ARRAY['novels','textbooks']::text[]),
  ('School supplies', 'school-supplies', 1, ARRAY['school','exercise books']::text[])
) AS v(name, slug, position, words)
JOIN "categories" p ON p."slug" = 'books-and-stationery'
ON CONFLICT ("slug") DO NOTHING;

INSERT INTO "categories" ("id", "name", "slug", "parent_id", "position", "search_words", "updated_at")
SELECT gen_random_uuid(), v.name, v.slug, p."id", v.position, v.words, NOW()
FROM (VALUES
  ('Photography', 'photography', 0, ARRAY['photoshoot','photo shoot','photos']::text[]),
  ('Repairs', 'repairs', 1, ARRAY['phone repair','fix']::text[]),
  ('Beauty services', 'beauty-services', 2, ARRAY['salon','barber','nails']::text[]),
  ('Tailoring', 'tailoring', 3, ARRAY['tailor','sewing']::text[]),
  ('Events', 'events', 4, ARRAY['catering','decor hire']::text[])
) AS v(name, slug, position, words)
JOIN "categories" p ON p."slug" = 'services'
ON CONFLICT ("slug") DO NOTHING;

-- File existing products: a category whose name or search words match the
-- product's old category text (most specific first), else Other.
UPDATE "products" pr
SET "category_id" = (
  SELECT c."id" FROM "categories" c
  WHERE LOWER(c."name") = LOWER(TRIM(pr."category"))
     OR LOWER(TRIM(pr."category")) = ANY (SELECT LOWER(w) FROM UNNEST(c."search_words") AS w)
  ORDER BY (c."parent_id" IS NULL), c."position"
  LIMIT 1
)
WHERE pr."category_id" IS NULL;

UPDATE "products"
SET "category_id" = (SELECT "id" FROM "categories" WHERE "slug" = 'other')
WHERE "category_id" IS NULL;

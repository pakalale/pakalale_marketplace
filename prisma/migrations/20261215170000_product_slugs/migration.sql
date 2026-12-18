-- Public product addresses (/p/<slug>) for products listed before slugs
-- existed. Same rule as src/lib/productLink.ts: the name in lower case with
-- runs of other characters turned into one dash, at most 60 characters, then
-- the first 8 characters of the id so two products with one name differ.
-- Only fills empty slugs; a product keeps its address when renamed.
UPDATE "products"
SET "slug" = COALESCE(
    NULLIF(TRIM(BOTH '-' FROM LEFT(REGEXP_REPLACE(LOWER("name"), '[^a-z0-9]+', '-', 'g'), 60)), ''),
    'product'
  ) || '-' || LEFT("id"::text, 8)
WHERE "slug" IS NULL;

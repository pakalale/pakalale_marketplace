-- Buyers see the real average (two 5-star reviews read 5.0). The weighted score
-- that keeps one lucky review from topping a list moves to its own column.
ALTER TABLE "shops" ADD COLUMN "rating_score" DECIMAL(3,2);
ALTER TABLE "products" ADD COLUMN "rating_score" DECIMAL(3,2);

-- Same sums as src/lib/rating.ts: five phantom ratings of 4.
UPDATE "shops" s
SET "rating" = ROUND(r.total::numeric / r.n, 2), "rating_score" = ROUND((r.total + 20)::numeric / (r.n + 5), 2)
FROM (SELECT "shop_id", SUM("rating") AS total, COUNT(*) AS n FROM "reviews" GROUP BY "shop_id") r
WHERE r."shop_id" = s."id";

UPDATE "products" p
SET "rating" = ROUND(r.total::numeric / r.n, 2), "rating_score" = ROUND((r.total + 20)::numeric / (r.n + 5), 2)
FROM (SELECT "product_id", SUM("rating") AS total, COUNT(*) AS n FROM "reviews" WHERE "product_id" IS NOT NULL GROUP BY "product_id") r
WHERE r."product_id" = p."id";

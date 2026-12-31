-- The stars each item in an order got, apart from the shop's own stars in "reviews".
-- Older reviews have no rows here: they carry "product_id" and keep counting for that item.
CREATE TABLE "review_items" (
    "review_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "rating" INTEGER NOT NULL,

    CONSTRAINT "review_items_pkey" PRIMARY KEY ("review_id", "product_id"),
    CONSTRAINT "review_items_rating_check" CHECK ("rating" BETWEEN 1 AND 5)
);

CREATE INDEX "review_items_product_id_idx" ON "review_items"("product_id");

ALTER TABLE "review_items" ADD CONSTRAINT "review_items_review_id_fkey" FOREIGN KEY ("review_id") REFERENCES "reviews"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "review_items" ADD CONSTRAINT "review_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Same rule as every table: Supabase's public API can't read or write it.
ALTER TABLE "review_items" ENABLE ROW LEVEL SECURITY;

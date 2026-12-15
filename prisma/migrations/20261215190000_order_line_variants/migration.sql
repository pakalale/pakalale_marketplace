-- Phase 3 (Buying). Additive: existing orders are unchanged.

-- Order lines remember the chosen version (Brown · 40), so one order can hold
-- two sizes of a product and a cancelled order restocks the right size. The
-- one-line-per-product rule is relaxed to allow that; checkout merges repeats
-- of the same product and version itself.
ALTER TABLE "order_items" ADD COLUMN "variant_id" UUID;
ALTER TABLE "order_items" ADD COLUMN "variant_label" TEXT;
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_variant_id_fkey"
  FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE SET NULL ON UPDATE CASCADE;
DROP INDEX "order_items_order_id_product_id_key";
CREATE INDEX "order_items_order_id_idx" ON "order_items"("order_id");

-- Who will collect, as typed at checkout.
ALTER TABLE "orders" ADD COLUMN "customer_name" VARCHAR(120);

-- "Mobile money: pay the shop's number when you collect."
ALTER TYPE "order_payment_method" ADD VALUE 'mobile_money';

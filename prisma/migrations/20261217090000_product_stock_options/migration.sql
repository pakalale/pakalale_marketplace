-- Products (5b): a product can be sold without a stock count, carry a pickup
-- note, and a service says whether buyers book a date or walk in. Defaults
-- keep every existing product exactly as it was.
ALTER TABLE "products" ADD COLUMN "track_stock" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "pickup_note" TEXT,
ADD COLUMN "service_mode" TEXT;

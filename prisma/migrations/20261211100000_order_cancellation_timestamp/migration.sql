ALTER TABLE "orders" ADD COLUMN "cancelled_at" TIMESTAMP(3);

UPDATE "orders"
SET "cancelled_at" = "updated_at"
WHERE "status" = 'cancelled'
  AND "cancelled_at" IS NULL;

CREATE INDEX "orders_cancelled_at_idx" ON "orders"("cancelled_at" DESC);

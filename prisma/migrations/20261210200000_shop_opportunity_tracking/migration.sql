-- CreateEnum
CREATE TYPE "ShopActivityEventType" AS ENUM ('shop_impression', 'shop_profile_view', 'product_impression', 'product_view', 'favourite', 'add_to_cart_attempt', 'checkout_attempt', 'availability_request', 'product_enquiry_attempt');

-- CreateEnum
CREATE TYPE "ShopActivitySource" AS ENUM ('feed', 'search', 'locations', 'direct_link', 'other');

-- CreateEnum
CREATE TYPE "ShopInterestStatus" AS ENUM ('active', 'withdrawn');

-- CreateTable
CREATE TABLE "shop_activity_events" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "product_id" UUID,
    "customer_id" UUID,
    "anonymous_session_id" TEXT,
    "event_type" "ShopActivityEventType" NOT NULL,
    "source" "ShopActivitySource" NOT NULL,
    "deduplication_key" TEXT NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shop_activity_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_interests" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "product_id" UUID,
    "customer_id" UUID NOT NULL,
    "status" "ShopInterestStatus" NOT NULL DEFAULT 'active',
    "requested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawn_at" TIMESTAMP(3),
    "notified_at" TIMESTAMP(3),

    CONSTRAINT "shop_interests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "shop_activity_events_deduplication_key_key" ON "shop_activity_events"("deduplication_key");

-- CreateIndex
CREATE INDEX "shop_activity_events_shop_id_created_at_idx" ON "shop_activity_events"("shop_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "shop_activity_events_product_id_created_at_idx" ON "shop_activity_events"("product_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "shop_interests_status_idx" ON "shop_interests"("status");

-- CreateIndex
CREATE UNIQUE INDEX "shop_interests_shop_id_customer_id_key" ON "shop_interests"("shop_id", "customer_id");

-- AddForeignKey
ALTER TABLE "shop_activity_events" ADD CONSTRAINT "shop_activity_events_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_activity_events" ADD CONSTRAINT "shop_activity_events_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_activity_events" ADD CONSTRAINT "shop_activity_events_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_interests" ADD CONSTRAINT "shop_interests_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_interests" ADD CONSTRAINT "shop_interests_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_interests" ADD CONSTRAINT "shop_interests_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


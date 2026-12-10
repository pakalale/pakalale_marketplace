-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('free', 'notice_period', 'active', 'payment_pending', 'expired', 'suspended');

-- CreateEnum
CREATE TYPE "SubscriptionPaymentStatus" AS ENUM ('pending', 'paid', 'failed');

-- CreateEnum
CREATE TYPE "RevenueTransactionType" AS ENUM ('platform_transaction', 'rental_payment', 'commission', 'other');

-- CreateEnum
CREATE TYPE "RevenueTransactionStatus" AS ENUM ('pending', 'completed', 'failed');

-- AlterTable
ALTER TABLE "platform_config" ADD COLUMN     "notice_period_days" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "shop_activation_target" INTEGER NOT NULL DEFAULT 100,
ALTER COLUMN "commission_rate" SET DEFAULT 0;

-- CreateTable
CREATE TABLE "revenue_configuration" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL DEFAULT 'default',
    "shop_commission_enabled" BOOLEAN NOT NULL DEFAULT false,
    "shop_commission_rate" DECIMAL(5,4) NOT NULL DEFAULT 0,
    "customer_commission_enabled" BOOLEAN NOT NULL DEFAULT false,
    "customer_commission_rate" DECIMAL(5,4) NOT NULL DEFAULT 0,
    "delivery_commission_enabled" BOOLEAN NOT NULL DEFAULT false,
    "delivery_commission_rate" DECIMAL(5,4) NOT NULL DEFAULT 0,
    "shop_rental_enabled" BOOLEAN NOT NULL DEFAULT true,
    "rental_price" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "rental_billing_period_days" INTEGER NOT NULL DEFAULT 30,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "revenue_configuration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_subscriptions" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'free',
    "started_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3),
    "next_payment_at" TIMESTAMP(3),
    "suspended_at" TIMESTAMP(3),
    "suspended_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shop_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_payments" (
    "id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "status" "SubscriptionPaymentStatus" NOT NULL DEFAULT 'pending',
    "amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "billing_period_start" TIMESTAMP(3),
    "billing_period_end" TIMESTAMP(3),
    "method" TEXT,
    "transaction_reference" TEXT,
    "paid_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subscription_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "revenue_transactions" (
    "id" UUID NOT NULL,
    "type" "RevenueTransactionType" NOT NULL DEFAULT 'platform_transaction',
    "status" "RevenueTransactionStatus" NOT NULL DEFAULT 'pending',
    "reference" TEXT,
    "amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "related_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "revenue_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "revenue_configuration_key_key" ON "revenue_configuration"("key");

-- CreateIndex
CREATE UNIQUE INDEX "shop_subscriptions_shop_id_key" ON "shop_subscriptions"("shop_id");

-- CreateIndex
CREATE INDEX "shop_subscriptions_status_idx" ON "shop_subscriptions"("status");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_payments_idempotency_key_key" ON "subscription_payments"("idempotency_key");

-- CreateIndex
CREATE INDEX "subscription_payments_subscription_id_idx" ON "subscription_payments"("subscription_id");

-- CreateIndex
CREATE INDEX "revenue_transactions_type_created_at_idx" ON "revenue_transactions"("type", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "revenue_transactions_type_reference_key" ON "revenue_transactions"("type", "reference");

-- AddForeignKey
ALTER TABLE "shop_subscriptions" ADD CONSTRAINT "shop_subscriptions_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "shop_subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Free-launch defaults: commissions are 0% until explicitly configured.
UPDATE "platform_config" SET "commission_rate" = 0;

-- Seed the revenue configuration defaults.
INSERT INTO "revenue_configuration" ("id", "key", "shop_commission_enabled", "shop_commission_rate", "customer_commission_enabled", "customer_commission_rate", "delivery_commission_enabled", "delivery_commission_rate", "shop_rental_enabled", "rental_price", "rental_billing_period_days", "created_at", "updated_at")
VALUES (gen_random_uuid(), 'default', false, 0, false, 0, false, 0, true, 0, 30, now(), now())
ON CONFLICT (key) DO NOTHING;

-- Redesign (Dec 2026): the tables and columns the new screens need.
-- Everything here is additive (new types, enum values, nullable or defaulted
-- columns, new tables), so the code on main keeps working against it.

-- CreateEnum
CREATE TYPE "order_cancelled_by" AS ENUM ('buyer', 'shop', 'system', 'admin');

-- CreateEnum
CREATE TYPE "report_kind" AS ENUM ('report', 'dispute');

-- CreateEnum
CREATE TYPE "report_target_type" AS ENUM ('order', 'shop', 'product', 'post', 'review', 'chat', 'user');

-- CreateEnum
CREATE TYPE "report_status" AS ENUM ('open', 'closed');

-- CreateEnum
CREATE TYPE "moderation_target_type" AS ENUM ('product', 'post', 'review', 'comment');

-- CreateEnum
CREATE TYPE "moderation_status" AS ENUM ('open', 'removed', 'allowed');

-- CreateEnum
CREATE TYPE "banner_status" AS ENUM ('draft', 'published', 'stopped');

-- CreateEnum
CREATE TYPE "notification_preference_kind" AS ENUM ('order_updates', 'pickup_reminders', 'messages', 'price_drops', 'back_in_stock', 'followed_shop_posts', 'pakalale_news');

-- CreateEnum
CREATE TYPE "content_page_kind" AS ENUM ('policy', 'help');

-- CreateEnum
CREATE TYPE "broadcast_audience" AS ENUM ('shop_owners', 'buyers', 'everyone');

-- CreateEnum
CREATE TYPE "broadcast_channel" AS ENUM ('push', 'sms');

-- CreateEnum
CREATE TYPE "broadcast_status" AS ENUM ('draft', 'scheduled', 'sending', 'sent', 'cancelled');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "auth_token_purpose" ADD VALUE 'phone_verification';
ALTER TYPE "auth_token_purpose" ADD VALUE 'sign_in_code';

-- AlterEnum
ALTER TYPE "order_status" ADD VALUE 'ready_for_pickup' AFTER 'approved';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "order_payment_method" ADD VALUE 'mtn_momo';
ALTER TYPE "order_payment_method" ADD VALUE 'zamtel_kwacha';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "deletion_requested_at" TIMESTAMP(3),
ADD COLUMN     "deletion_scheduled_for" TIMESTAMP(3),
ADD COLUMN     "failed_sign_in_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "new_device_code_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "phone_verified_at" TIMESTAMP(3),
ADD COLUMN     "share_phone_with_shops" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "show_market_on_profile" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "sign_in_locked_until" TIMESTAMP(3),
ADD COLUMN     "totp_enabled_at" TIMESTAMP(3),
ADD COLUMN     "totp_secret" TEXT;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "category_id" UUID,
ADD COLUMN     "is_service" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "slug" TEXT;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "cancelled_by" "order_cancelled_by",
ADD COLUMN     "collect_by" DATE,
ADD COLUMN     "collected_at" TIMESTAMP(3),
ADD COLUMN     "collected_payment_method" "order_payment_method",
ADD COLUMN     "confirm_by" TIMESTAMP(3),
ADD COLUMN     "confirmed_at" TIMESTAMP(3),
ADD COLUMN     "handed_over_by_id" UUID,
ADD COLUMN     "pickup_code" VARCHAR(4),
ADD COLUMN     "pickup_code_attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "ready_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "chats" ADD COLUMN     "order_id" UUID,
ADD COLUMN     "product_id" UUID;

-- AlterTable
ALTER TABLE "messages" ADD COLUMN     "meta" JSONB;

-- AlterTable
ALTER TABLE "demand_records" ADD COLUMN     "closed_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "platform_config" ADD COLUMN     "delivery_enabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "maintenance_message" VARCHAR(300),
ADD COLUMN     "maintenance_mode" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "maintenance_until" TIMESTAMP(3),
ADD COLUMN     "online_payment_enabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "order_reply_minutes" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN     "ready_hold_days" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "sms_sender_name" VARCHAR(11) NOT NULL DEFAULT 'PAKALALE',
ADD COLUMN     "support_phone" VARCHAR(20);

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "slug" TEXT NOT NULL,
    "parent_id" UUID,
    "position" INTEGER NOT NULL DEFAULT 0,
    "search_words" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "image_url" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_follows" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shop_follows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saved_products" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "saved_price" DECIMAL(12,2) NOT NULL,
    "last_notified_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saved_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promotions" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "post_id" UUID,
    "promo_price" DECIMAL(12,2) NOT NULL,
    "normal_price" DECIMAL(12,2) NOT NULL,
    "starts_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "stopped_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "promotions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "banners" (
    "id" UUID NOT NULL,
    "title" VARCHAR(60) NOT NULL,
    "subtitle" VARCHAR(60) NOT NULL DEFAULT '',
    "category_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "location_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "status" "banner_status" NOT NULL DEFAULT 'draft',
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "banners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reports" (
    "id" UUID NOT NULL,
    "kind" "report_kind" NOT NULL DEFAULT 'report',
    "reporter_id" UUID NOT NULL,
    "target_type" "report_target_type" NOT NULL,
    "target_id" UUID NOT NULL,
    "order_id" UUID,
    "shop_id" UUID,
    "reason" VARCHAR(60) NOT NULL,
    "details" VARCHAR(2000),
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "shop_statement" VARCHAR(2000),
    "is_urgent" BOOLEAN NOT NULL DEFAULT false,
    "status" "report_status" NOT NULL DEFAULT 'open',
    "assigned_to_id" UUID,
    "reply_due_at" TIMESTAMP(3),
    "decision" VARCHAR(60),
    "decision_message" VARCHAR(2000),
    "decided_by_id" UUID,
    "decided_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "moderation_flags" (
    "id" UUID NOT NULL,
    "target_type" "moderation_target_type" NOT NULL,
    "target_id" UUID NOT NULL,
    "shop_id" UUID,
    "rule" VARCHAR(40) NOT NULL,
    "excerpt" VARCHAR(500) NOT NULL DEFAULT '',
    "status" "moderation_status" NOT NULL DEFAULT 'open',
    "decided_by_id" UUID,
    "decided_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "moderation_flags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "walk_in_sales" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "product_id" UUID,
    "product_name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price" DECIMAL(12,2) NOT NULL,
    "unit_cost" DECIMAL(12,2),
    "total" DECIMAL(12,2) NOT NULL,
    "payment_method" "order_payment_method" NOT NULL,
    "recorded_by_id" UUID NOT NULL,
    "undone_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "walk_in_sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_payment_methods" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "method" "order_payment_method" NOT NULL,
    "account_number" VARCHAR(20),
    "account_name" VARCHAR(120),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shop_payment_methods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_special_days" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "label" VARCHAR(80) NOT NULL DEFAULT '',
    "is_closed" BOOLEAN NOT NULL DEFAULT true,
    "opens_at" VARCHAR(5),
    "closes_at" VARCHAR(5),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shop_special_days_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "notification_preference_kind" NOT NULL,
    "push" BOOLEAN NOT NULL DEFAULT true,
    "sms" BOOLEAN NOT NULL DEFAULT false,
    "email" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_devices" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "user_agent" VARCHAR(255),
    "city" VARCHAR(80),
    "trusted_until" TIMESTAMP(3),
    "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_pages" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "kind" "content_page_kind" NOT NULL,
    "live_version" INTEGER,
    "helpful_yes" INTEGER NOT NULL DEFAULT 0,
    "helpful_no" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "content_pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_page_versions" (
    "id" UUID NOT NULL,
    "page_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "summary" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "body" TEXT NOT NULL,
    "change_note" VARCHAR(300),
    "edited_by_id" UUID,
    "published_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_page_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "broadcasts" (
    "id" UUID NOT NULL,
    "audience" "broadcast_audience" NOT NULL,
    "location_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "channels" "broadcast_channel"[],
    "message" VARCHAR(480) NOT NULL,
    "status" "broadcast_status" NOT NULL DEFAULT 'draft',
    "scheduled_for" TIMESTAMP(3),
    "sent_at" TIMESTAMP(3),
    "recipient_count" INTEGER NOT NULL DEFAULT 0,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "broadcasts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "categories_slug_key" ON "categories"("slug");

-- CreateIndex
CREATE INDEX "categories_parent_id_position_idx" ON "categories"("parent_id", "position");

-- CreateIndex
CREATE INDEX "shop_follows_shop_id_idx" ON "shop_follows"("shop_id");

-- CreateIndex
CREATE UNIQUE INDEX "shop_follows_user_id_shop_id_key" ON "shop_follows"("user_id", "shop_id");

-- CreateIndex
CREATE INDEX "saved_products_product_id_idx" ON "saved_products"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "saved_products_user_id_product_id_key" ON "saved_products"("user_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "promotions_post_id_key" ON "promotions"("post_id");

-- CreateIndex
CREATE INDEX "promotions_ends_at_idx" ON "promotions"("ends_at");

-- CreateIndex
CREATE INDEX "promotions_product_id_ends_at_idx" ON "promotions"("product_id", "ends_at");

-- CreateIndex
CREATE INDEX "promotions_shop_id_created_at_idx" ON "promotions"("shop_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "banners_status_starts_at_ends_at_idx" ON "banners"("status", "starts_at", "ends_at");

-- CreateIndex
CREATE INDEX "reports_kind_status_created_at_idx" ON "reports"("kind", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "reports_target_type_target_id_idx" ON "reports"("target_type", "target_id");

-- CreateIndex
CREATE INDEX "reports_order_id_idx" ON "reports"("order_id");

-- CreateIndex
CREATE INDEX "reports_shop_id_idx" ON "reports"("shop_id");

-- CreateIndex
CREATE INDEX "moderation_flags_status_created_at_idx" ON "moderation_flags"("status", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "moderation_flags_target_type_target_id_rule_key" ON "moderation_flags"("target_type", "target_id", "rule");

-- CreateIndex
CREATE INDEX "walk_in_sales_shop_id_created_at_idx" ON "walk_in_sales"("shop_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "shop_payment_methods_shop_id_method_key" ON "shop_payment_methods"("shop_id", "method");

-- CreateIndex
CREATE UNIQUE INDEX "shop_special_days_shop_id_date_key" ON "shop_special_days"("shop_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "notification_preferences_user_id_kind_key" ON "notification_preferences"("user_id", "kind");

-- CreateIndex
CREATE INDEX "user_devices_user_id_last_seen_at_idx" ON "user_devices"("user_id", "last_seen_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "content_pages_slug_key" ON "content_pages"("slug");

-- CreateIndex
CREATE INDEX "content_pages_kind_idx" ON "content_pages"("kind");

-- CreateIndex
CREATE UNIQUE INDEX "content_page_versions_page_id_version_key" ON "content_page_versions"("page_id", "version");

-- CreateIndex
CREATE INDEX "broadcasts_status_scheduled_for_idx" ON "broadcasts"("status", "scheduled_for");

-- CreateIndex
CREATE UNIQUE INDEX "products_slug_key" ON "products"("slug");

-- CreateIndex
CREATE INDEX "products_category_id_idx" ON "products"("category_id");

-- CreateIndex
CREATE INDEX "orders_status_confirm_by_idx" ON "orders"("status", "confirm_by");

-- CreateIndex
CREATE INDEX "chats_order_id_idx" ON "chats"("order_id");

-- CreateIndex
CREATE INDEX "chats_product_id_idx" ON "chats"("product_id");

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_handed_over_by_id_fkey" FOREIGN KEY ("handed_over_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chats" ADD CONSTRAINT "chats_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chats" ADD CONSTRAINT "chats_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_follows" ADD CONSTRAINT "shop_follows_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_follows" ADD CONSTRAINT "shop_follows_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_products" ADD CONSTRAINT "saved_products_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_products" ADD CONSTRAINT "saved_products_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "banners" ADD CONSTRAINT "banners_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_assigned_to_id_fkey" FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_decided_by_id_fkey" FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_flags" ADD CONSTRAINT "moderation_flags_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_flags" ADD CONSTRAINT "moderation_flags_decided_by_id_fkey" FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "walk_in_sales" ADD CONSTRAINT "walk_in_sales_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "walk_in_sales" ADD CONSTRAINT "walk_in_sales_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "walk_in_sales" ADD CONSTRAINT "walk_in_sales_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_payment_methods" ADD CONSTRAINT "shop_payment_methods_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_special_days" ADD CONSTRAINT "shop_special_days_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_devices" ADD CONSTRAINT "user_devices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_page_versions" ADD CONSTRAINT "content_page_versions_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "content_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_page_versions" ADD CONSTRAINT "content_page_versions_edited_by_id_fkey" FOREIGN KEY ("edited_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "broadcasts" ADD CONSTRAINT "broadcasts_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Keep Supabase's public API roles out of the new tables, as
-- 20261211200000_lock_public_api does for the others. The app connects as the
-- table owner, which row level security doesn't restrict.
ALTER TABLE "categories" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "shop_follows" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "saved_products" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "promotions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "banners" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "moderation_flags" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "walk_in_sales" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "shop_payment_methods" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "shop_special_days" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification_preferences" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_devices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "content_pages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "content_page_versions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "broadcasts" ENABLE ROW LEVEL SECURITY;

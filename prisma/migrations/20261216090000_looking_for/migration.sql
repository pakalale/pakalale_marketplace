-- Looking-for posts (B14): link the demand record to its feed post, and keep
-- the buyer's category and budget. New posts come down after 7 days; rows
-- that already exist keep their own expiry.
ALTER TABLE "demand_records" ADD COLUMN "feed_post_id" UUID,
ADD COLUMN "category_id" UUID,
ADD COLUMN "budget_min" DECIMAL(12,2),
ADD COLUMN "budget_max" DECIMAL(12,2),
ALTER COLUMN "expires_at" SET DEFAULT now() + interval '7 days';

CREATE UNIQUE INDEX "demand_records_feed_post_id_key" ON "demand_records"("feed_post_id");

ALTER TABLE "demand_records" ADD CONSTRAINT "demand_records_feed_post_id_fkey" FOREIGN KEY ("feed_post_id") REFERENCES "feed_posts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "demand_records" ADD CONSTRAINT "demand_records_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

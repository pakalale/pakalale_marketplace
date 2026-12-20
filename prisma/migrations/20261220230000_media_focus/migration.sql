-- Photos (11f): where the product is in the photo, as the seller tapped it
-- (0 to 1 from the left and from the top), and whether the photo has
-- see-through pixels (a product cut-out). Nullable or defaulted, so existing
-- rows and running code are unaffected.
ALTER TABLE "media" ADD COLUMN "focus_x" DOUBLE PRECISION;
ALTER TABLE "media" ADD COLUMN "focus_y" DOUBLE PRECISION;
ALTER TABLE "media" ADD COLUMN "has_alpha" BOOLEAN NOT NULL DEFAULT false;

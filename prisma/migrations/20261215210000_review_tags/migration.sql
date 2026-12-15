-- Phase 3b: the review sheet's "What went well?" chips. Additive.
ALTER TABLE "reviews" ADD COLUMN "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Photos (11b): each uploaded photo's size and main colour, kept once and looked
-- up by its address, so a page can hold the right space before the photo loads.
-- A photo with no row here still shows; it just gets a square box.
CREATE TABLE "media" (
    "url" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "colour" TEXT,
    "show_whole" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_pkey" PRIMARY KEY ("url")
);

-- Same rule as every table: Supabase's public API can't read or write it.
ALTER TABLE "media" ENABLE ROW LEVEL SECURITY;

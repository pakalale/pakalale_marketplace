import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { SHOP_CARD_SELECT, shopSearchWhere, toShopHits } from "@/lib/shopCards";
import { LIVE_SHOP, searchWords } from "@/lib/discover";
import { marketImage } from "@/lib/marketImages";
import { correctSpelling } from "@/lib/spelling";

/** Shops and markets matching a search: the Shops and Markets tabs. Products come from /api/discover/products. */
export async function GET(request: NextRequest) {
  try {
    const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 80);
    const words = searchWords(q);
    if (words.length === 0) return NextResponse.json({ shops: [], markets: [] });

    const find = (words: string[]) => Promise.all([
      prisma.shop.findMany({
        where: { ...LIVE_SHOP, AND: shopSearchWhere(words) } satisfies Prisma.ShopWhereInput,
        take: 40,
        orderBy: [{ status: "desc" }, { ratingScore: { sort: "desc", nulls: "last" } }],
        select: SHOP_CARD_SELECT,
      }),
      prisma.location.findMany({
        where: {
          locationType: "Area",
          status: { not: "Inactive" },
          OR: words.flatMap((w) => [
            { name: { contains: w, mode: "insensitive" as const } },
            { specialties: { has: w } },
            { shops: { some: { ...LIVE_SHOP, products: { some: { isAvailable: true, name: { contains: w, mode: "insensitive" as const } } } } } },
          ]),
        },
        take: 20,
        select: {
          name: true, slug: true, image: true,
          shops: { where: LIVE_SHOP, select: { _count: { select: { products: { where: { isAvailable: true } } } } } },
        },
      }),
    ]);

    let [shopRows, marketRows] = await find(words);
    // The same help with spelling as the Products tab.
    let corrected: { from: string; to: string } | null = null;
    const fixed = !shopRows.length && !marketRows.length ? await correctSpelling(words) : null;
    if (fixed) {
      const [shopsFound, marketsFound] = await find(fixed);
      if (shopsFound.length || marketsFound.length) {
        corrected = { from: q.toLowerCase(), to: fixed.join(" ") };
        shopRows = shopsFound;
        marketRows = marketsFound;
      }
    }

    const session = await getSessionUser(request);
    const shops = await toShopHits(shopRows, session?.id ?? null);
    const markets = marketRows.map((m) => ({
      name: m.name,
      slug: m.slug,
      photo: m.image || (marketImage(m.slug) ?? null),
      shopCount: m.shops.length,
      productCount: m.shops.reduce((sum, s) => sum + s._count.products, 0),
    }));
    return NextResponse.json({ shops, markets, corrected });
  } catch (error) {
    console.error("Discover search error:", error);
    return NextResponse.json({ error: "Couldn't search shops and markets" }, { status: 500 });
  }
}

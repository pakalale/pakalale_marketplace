import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { getShopsAvailability } from "@/lib/shopAvailability";
import { LIVE_SHOP, searchWords } from "@/lib/discover";
import { marketImage } from "@/lib/marketImages";

/** Shops and markets matching a search: the Shops and Markets tabs. Products come from /api/discover/products. */
export async function GET(request: NextRequest) {
  try {
    const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 80);
    const words = searchWords(q);
    if (words.length === 0) return NextResponse.json({ shops: [], markets: [] });

    const shopWhere: Prisma.ShopWhereInput = {
      ...LIVE_SHOP,
      AND: words.map((w) => ({
        OR: [
          { name: { contains: w, mode: "insensitive" } },
          { description: { contains: w, mode: "insensitive" } },
          { specialties: { has: w } },
          { location: { name: { contains: w, mode: "insensitive" } } },
          { products: { some: { isAvailable: true, name: { contains: w, mode: "insensitive" } } } },
        ],
      })),
    };
    const [shopRows, marketRows] = await Promise.all([
      prisma.shop.findMany({
        where: shopWhere,
        take: 40,
        orderBy: [{ status: "desc" }, { rating: { sort: "desc", nulls: "last" } }],
        select: {
          id: true, ownerId: true, name: true, status: true, profileImageUrl: true, rating: true, totalReviews: true,
          location: { select: { name: true } },
          _count: { select: { products: { where: { isAvailable: true } } } },
          products: { where: { isAvailable: true }, take: 3, orderBy: { soldCount: "desc" }, select: { name: true, imagesUrl: true } },
        },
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

    const session = await getSessionUser(request);
    const [availability, follows] = await Promise.all([
      getShopsAvailability(shopRows.map((s) => s.id)),
      session
        ? prisma.shopFollow.findMany({ where: { userId: session.id, shopId: { in: shopRows.map((s) => s.id) } }, select: { shopId: true } })
        : Promise.resolve([]),
    ]);
    const followed = new Set(follows.map((f) => f.shopId));
    const shops = shopRows
      .filter((s) => availability.get(s.id)?.trading !== false)
      .map((s) => ({
        id: s.id,
        ownerId: s.ownerId,
        name: s.name,
        logo: s.profileImageUrl,
        verified: s.status === "Verified",
        marketName: s.location?.name ?? null,
        rating: s.rating === null ? null : Number(s.rating),
        reviewCount: s.totalReviews,
        productCount: s._count.products,
        thumbs: s.products.map((p) => ({ src: p.imagesUrl[0] ?? null, alt: p.name })),
        following: followed.has(s.id),
      }));
    const markets = marketRows.map((m) => ({
      name: m.name,
      slug: m.slug,
      photo: m.image || (marketImage(m.slug) ?? null),
      shopCount: m.shops.length,
      productCount: m.shops.reduce((sum, s) => sum + s._count.products, 0),
    }));
    return NextResponse.json({ shops, markets });
  } catch (error) {
    console.error("Discover search error:", error);
    return NextResponse.json({ error: "Couldn't search shops and markets" }, { status: 500 });
  }
}

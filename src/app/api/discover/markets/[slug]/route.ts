import { NextRequest, NextResponse } from "next/server";
import { LIVE_SHOP, PRODUCT_CARD_SELECT, activePromotions, toDiscoverProduct, withPhotoDetails } from "@/lib/discover";
import { MARKET_WHERE, isNewShop, marketRating, shopCategoryLine, tradingShops } from "@/lib/markets";
import { marketHours } from "@/lib/openingHours";
import { marketImage } from "@/lib/marketImages";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One market: its details, the shops in it and its most popular products.
 * Accepts the slug or, for old links, the id.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const location = await prisma.location.findFirst({
      where: { ...MARKET_WHERE, OR: [{ slug }, ...(UUID.test(slug) ? [{ id: slug }] : [])] },
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        image: true,
        hours: true,
        province: true,
        latitude: true,
        longitude: true,
        parent: { select: { name: true } },
      },
    });
    if (!location) return NextResponse.json({ error: "Market not found", code: "NOT_FOUND" }, { status: 404 });

    const session = await getSessionUser(request);
    const [shops, rating] = await Promise.all([tradingShops({ locationId: location.id }), marketRating(location.id)]);
    const shopIds = shops.map((s) => s.id);
    const [follows, rows] = await Promise.all([
      session ? prisma.shopFollow.findMany({ where: { userId: session.id, shopId: { in: shopIds } }, select: { shopId: true } }) : [],
      prisma.product.findMany({
        where: { isAvailable: true, shopId: { in: shopIds }, shop: LIVE_SHOP },
        select: PRODUCT_CARD_SELECT,
        orderBy: [{ soldCount: "desc" }, { createdAt: "desc" }],
        take: 4,
      }),
    ]);
    const promos = await activePromotions(rows.map((r) => r.id));
    const followed = new Set(follows.map((f) => f.shopId));
    const { range, status } = marketHours(location.hours);

    // Unique visitors count from last 30 days, online from last 5 minutes
    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const locActs = await prisma.locationActivity.findMany({
      where: { locationSlug: location.slug, activityType: "LocationVisit" },
      select: { visitorKey: true, timestamp: true },
    });
    const uniqueVisitorKeys = new Set(locActs.map((a) => a.visitorKey));
    const onlineVisitorKeys = new Set(locActs.filter((a) => a.timestamp >= fiveMinAgo).map((a) => a.visitorKey));
    const returningVisitorKeys = [...uniqueVisitorKeys].filter((k) => {
      const kActs = locActs.filter((a) => a.visitorKey === k);
      return kActs.length > 1;
    });

    return NextResponse.json({
      market: {
        id: location.id,
        slug: location.slug,
        name: location.name,
        description: location.description || null,
        image: location.image || marketImage(location.slug) || null,
        place: [location.parent?.name, location.province].filter((p, i, all) => p && all.indexOf(p) === i).join(", ") || null,
        hours: range,
        status,
        lat: location.latitude,
        lng: location.longitude,
        rating: rating.rating,
        ratingCount: rating.count,
        shopCount: shops.length,
        productCount: shops.reduce((sum, s) => sum + s.productCount, 0),
        uniqueVisitors: uniqueVisitorKeys.size,
        onlineVisitors: onlineVisitorKeys.size,
        returningVisitors: returningVisitorKeys.length,
      },
      shops: shops
        // Verified first, then the shops with the most to buy.
        .sort((a, b) => Number(b.verified) - Number(a.verified) || b.productCount - a.productCount || a.name.localeCompare(b.name))
        .map((s) => ({
          id: s.id,
          ownerId: s.ownerId,
          name: s.name,
          logo: s.logo,
          verified: s.verified,
          categories: shopCategoryLine(s.categories),
          productCount: s.productCount,
          isNew: isNewShop(s),
          following: followed.has(s.id),
        })),
      popular: await withPhotoDetails(rows.map((r) => toDiscoverProduct(r, promos.get(r.id)))),
    });
  } catch (error) {
    console.error("Discover market error:", error);
    return NextResponse.json({ error: "Failed to load market" }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { getShopsAvailability } from "@/lib/shopAvailability";
import { getCached, setCache } from "@/lib/cache";
import { marketHours } from "@/lib/openingHours";
import { marketImage } from "@/lib/marketImages";

/**
 * The home page's right rail: markets near the visitor, and (signed in) a few
 * shops they don't follow yet.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    const viewer = session ? await prisma.user.findUnique({ where: { id: session.id }, select: { location: true } }) : null;

    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);
    const marketsKey = `rail:markets:${viewer?.location ?? ""}`;
    let markets = getCached(marketsKey) as { name: string; slug: string; image: string | null; shopCount: number; status: string | null; open: boolean; uniqueVisitors: number; onlineVisitors: number }[] | null;
    if (!markets) {
      const [rows, activities] = await Promise.all([
        prisma.location.findMany({
          where: { locationType: "Area", status: { not: "Inactive" } },
          select: { name: true, slug: true, image: true, hours: true, _count: { select: { shops: { where: { status: { in: ["Verified", "Pending"] } } } } } },
        }),
        prisma.locationActivity.findMany({
          where: { activityType: "LocationVisit" },
          select: { locationSlug: true, visitorKey: true, timestamp: true },
        }),
      ]);
      markets = rows
        .map((row) => {
          const status = marketHours(row.hours).status;
          const slug = row.slug.toLowerCase();
          const locActs = activities.filter((a) => a.locationSlug === slug);
          const uniqueKeys = new Set(locActs.map((a) => a.visitorKey));
          const onlineKeys = new Set(locActs.filter((a) => a.timestamp >= fiveMinAgo).map((a) => a.visitorKey));
          return { name: row.name, slug: row.slug, image: row.image || marketImage(row.slug, null) || null, shopCount: row._count.shops, status: status?.label ?? null, open: status?.tone === "success", uniqueVisitors: uniqueKeys.size, onlineVisitors: onlineKeys.size };
        })
        // A market with no shops yet has nothing to show a buyer.
        .filter((market) => market.shopCount > 0)
        // The visitor's own market first, then the busiest.
        .sort((a, b) => Number(b.slug === viewer?.location) - Number(a.slug === viewer?.location) || b.shopCount - a.shopCount || a.name.localeCompare(b.name))
        // The phone strip scrolls through more; the desktop list shows the first few.
        .slice(0, 8);
      setCache(marketsKey, markets, 60_000);
    }

    let shops: unknown[] = [];
    if (session && session.role === "customer") {
      const followed = await prisma.shopFollow.findMany({ where: { userId: session.id }, select: { shopId: true } });
      const candidates = await prisma.shop.findMany({
        where: {
          status: { in: ["Verified", "Pending"] },
          ownerId: { not: session.id },
          id: { notIn: followed.map((f) => f.shopId) },
          products: { some: { isAvailable: true } },
        },
        orderBy: [{ status: "desc" }, { rating: { sort: "desc", nulls: "last" } }, { totalReviews: "desc" }],
        take: 8,
        select: {
          id: true, name: true, ownerId: true, status: true, profileImageUrl: true,
          location: { select: { name: true, slug: true } },
          _count: { select: { products: { where: { isAvailable: true } } } },
        },
      });
      const availability = await getShopsAvailability(candidates.map((shop) => shop.id));
      shops = candidates
        .filter((shop) => availability.get(shop.id)?.trading !== false)
        .sort((a, b) => Number(b.location?.slug === viewer?.location) - Number(a.location?.slug === viewer?.location))
        .slice(0, 3)
        .map((shop) => ({
          id: shop.id,
          ownerId: shop.ownerId,
          name: shop.name,
          logo: shop.profileImageUrl,
          verified: shop.status === "Verified",
          marketName: shop.location?.name ?? null,
          productCount: shop._count.products,
        }));
    }

    return NextResponse.json({ markets, shops });
  } catch (error) {
    console.error("Discover rail error:", error);
    return NextResponse.json({ error: "Couldn't load suggestions" }, { status: 500 });
  }
}

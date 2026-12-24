import { NextRequest, NextResponse } from "next/server";
import { getCached, setCache } from "@/lib/cache";
import { MARKET_WHERE, tradingShops } from "@/lib/markets";
import { marketImage } from "@/lib/marketImages";
import { marketHours } from "@/lib/openingHours";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";

interface MarketRow {
  id: string;
  slug: string;
  name: string;
  image: string | null;
  area: string | null;
  shopCount: number;
  productCount: number;
  hours: string | null;
  status: { label: string; tone: string } | null;
  lat: number | null;
  lng: number | null;
  uniqueVisitors: number;
  onlineVisitors: number;
}

/**
 * Every market for the Markets page: shop and product counts, open now, and
 * coordinates for "Nearest first" and the map. Sorting happens in the
 * browser, which may know where the visitor is.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    const viewer = session ? await prisma.user.findUnique({ where: { id: session.id }, select: { location: true } }) : null;

    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);
    let markets = getCached("discover:markets") as Omit<MarketRow, "status">[] | null;
    if (!markets) {
      const [rows, shops, activities] = await Promise.all([
        prisma.location.findMany({
          where: MARKET_WHERE,
          select: { id: true, slug: true, name: true, image: true, hours: true, latitude: true, longitude: true, parent: { select: { name: true } } },
        }),
        tradingShops({ location: MARKET_WHERE }),
        prisma.locationActivity.findMany({
          where: { activityType: "LocationVisit" },
          select: { locationSlug: true, visitorKey: true, timestamp: true },
        }),
      ]);
      markets = rows.map((row) => {
        const here = shops.filter((s) => s.locationId === row.id);
        const slug = row.slug.toLowerCase();
        const locActs = activities.filter((a) => a.locationSlug === slug);
        const uniqueKeys = new Set(locActs.map((a) => a.visitorKey));
        const onlineKeys = new Set(locActs.filter((a) => a.timestamp >= fiveMinAgo).map((a) => a.visitorKey));
        return {
          id: row.id,
          slug: row.slug,
          name: row.name,
          image: row.image || marketImage(row.slug) || null,
          area: row.parent?.name ?? null,
          shopCount: here.length,
          productCount: here.reduce((sum, s) => sum + s.productCount, 0),
          hours: row.hours,
          lat: row.latitude,
          lng: row.longitude,
          uniqueVisitors: uniqueKeys.size,
          onlineVisitors: onlineKeys.size,
        };
      });
      setCache("discover:markets", markets, 60_000);
    }

    // Open-now is worked out per request; only the counts are cached.
    const withStatus: MarketRow[] = markets.map((m) => {
      const { range, status } = marketHours(m.hours ?? "");
      return { ...m, hours: range, status };
    });
    const viewerMarket = viewer?.location ? withStatus.find((m) => m.slug === viewer.location || m.name.toLowerCase() === viewer.location!.toLowerCase())?.slug ?? null : null;
    return NextResponse.json({ markets: withStatus, viewerMarket });
  } catch (error) {
    console.error("Discover markets error:", error);
    return NextResponse.json({ error: "Failed to load markets" }, { status: 500 });
  }
}

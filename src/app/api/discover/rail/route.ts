import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { getShopsAvailability } from "@/lib/shopAvailability";
import { getCached, setCache } from "@/lib/cache";

const LUSAKA_TZ = "Africa/Lusaka";

/** Minutes since midnight in Lusaka, whatever the server's own time zone. */
function lusakaMinutes(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: LUSAKA_TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return get("hour") * 60 + get("minute");
}

/**
 * Market hours are free text today ("08:00 - 18:00"). When they read as one
 * opening and closing time, say "Open now" or "Closes 18:00"; otherwise say
 * nothing rather than guess.
 */
function hoursStatus(hours: string): string | null {
  const m = hours.match(/(\d{1,2})[:.h](\d{2})\s*[-–to]+\s*(\d{1,2})[:.h](\d{2})/i);
  if (!m) return null;
  const open = Number(m[1]) * 60 + Number(m[2]);
  const close = Number(m[3]) * 60 + Number(m[4]);
  const now = lusakaMinutes();
  if (now < open || now >= close) return "Closed now";
  if (close - now <= 120) return `Closes ${m[3].padStart(2, "0")}:${m[4]}`;
  return "Open now";
}

/**
 * The home page's right rail: markets near the visitor, and (signed in) a few
 * shops they don't follow yet.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    const viewer = session ? await prisma.user.findUnique({ where: { id: session.id }, select: { location: true } }) : null;

    const marketsKey = `rail:markets:${viewer?.location ?? ""}`;
    let markets = getCached(marketsKey) as { name: string; slug: string; image: string | null; shopCount: number; status: string | null }[] | null;
    if (!markets) {
      const rows = await prisma.location.findMany({
        where: { locationType: "Area", status: { not: "Inactive" } },
        select: { name: true, slug: true, image: true, hours: true, _count: { select: { shops: { where: { status: { in: ["Verified", "Pending"] } } } } } },
      });
      markets = rows
        .map((row) => ({ name: row.name, slug: row.slug, image: row.image || null, shopCount: row._count.shops, status: hoursStatus(row.hours) }))
        // A market with no shops yet has nothing to show a buyer.
        .filter((market) => market.shopCount > 0)
        // The visitor's own market first, then the busiest.
        .sort((a, b) => Number(b.slug === viewer?.location) - Number(a.slug === viewer?.location) || b.shopCount - a.shopCount || a.name.localeCompare(b.name))
        .slice(0, 3);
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

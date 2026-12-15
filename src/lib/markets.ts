import type { Prisma } from "@prisma/client";
import { LIVE_SHOP } from "@/lib/discover";
import { prisma } from "@/lib/prisma";
import { fairRating } from "@/lib/rating";
import { getShopsAvailability } from "@/lib/shopAvailability";

/**
 * Markets are `locations` rows of type Area. Shared by the Markets list, the
 * market page and the storefront, so all three count shops and products the
 * same way: only shops that may trade, and only products on sale.
 */

export const MARKET_WHERE: Prisma.LocationWhereInput = { locationType: "Area", status: { not: "Inactive" } };

export interface MarketShop {
  id: string;
  ownerId: string;
  name: string;
  logo: string | null;
  verified: boolean;
  createdAt: Date;
  productCount: number;
  /** The categories most of its products are in, for "Electronics · 8 products". */
  categories: string[];
}

/** Live, trading shops per market with their on-sale product counts. */
export async function tradingShops(where: Prisma.ShopWhereInput): Promise<(MarketShop & { locationId: string | null })[]> {
  const shops = await prisma.shop.findMany({
    where: { ...LIVE_SHOP, ...where },
    select: {
      id: true,
      ownerId: true,
      name: true,
      profileImageUrl: true,
      status: true,
      createdAt: true,
      locationId: true,
      products: {
        where: { isAvailable: true },
        select: { categoryRef: { select: { name: true, parent: { select: { name: true } } } } },
      },
    },
  });
  const availability = await getShopsAvailability(shops.map((s) => s.id));
  return shops
    .filter((s) => availability.get(s.id)?.trading !== false)
    .map((s) => {
      const counts = new Map<string, number>();
      for (const p of s.products) {
        const top = p.categoryRef?.parent?.name ?? p.categoryRef?.name;
        if (top && top !== "Other") counts.set(top, (counts.get(top) ?? 0) + 1);
      }
      return {
        id: s.id,
        ownerId: s.ownerId,
        name: s.name,
        logo: s.profileImageUrl || null,
        verified: s.status === "Verified",
        createdAt: s.createdAt,
        locationId: s.locationId,
        productCount: s.products.length,
        categories: [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name).slice(0, 2),
      };
    });
}

/**
 * Every shop review in a market, scored the way shop ratings are (fairRating
 * pulls a handful of reviews towards the middle), with how many there are.
 */
export async function marketRating(locationId: string): Promise<{ rating: number | null; count: number }> {
  const agg = await prisma.review.aggregate({ where: { shop: { locationId, ...LIVE_SHOP } }, _sum: { rating: true }, _count: { _all: true } });
  const count = agg._count._all;
  return { rating: count ? Math.round(fairRating(agg._sum.rating ?? 0, count) * 10) / 10 : null, count };
}

/** "Fashion, tech" style line for a shop card. */
export function shopCategoryLine(categories: string[]): string | null {
  if (categories.length === 0) return null;
  return categories.map((c, i) => (i === 0 ? c : c.toLowerCase())).join(", ");
}

/** A shop opened in the last 30 days with nothing listed yet reads "New shop". */
export function isNewShop(shop: { createdAt: Date; productCount: number }): boolean {
  return shop.productCount === 0 && Date.now() - shop.createdAt.getTime() < 30 * 86_400_000;
}

const MOBILE_MONEY = new Set(["AirtelMoney", "MtnMomo", "ZamtelKwacha"]);

/** "Cash or mobile money at pickup", from the methods the shop has switched on. */
export function paymentLine(methods: string[]): string | null {
  const cash = methods.includes("Cash");
  const mobile = methods.some((m) => MOBILE_MONEY.has(m));
  if (cash && mobile) return "Cash or mobile money at pickup";
  if (cash) return "Cash at pickup";
  if (mobile) return "Mobile money at pickup";
  return null;
}

import { prisma } from "@/lib/prisma";
import { mainCategory } from "@/lib/shopCategory";
import { lusakaNow } from "@/lib/openingHours";
import { formatMoney } from "@/lib/format";
import { lusakaMidnight, ownShop, setupSteps } from "@/lib/shopHome";
import { smartIdeas } from "@/lib/smartProducts";
import { verifyStateOf } from "@/lib/shopVerification";

/**
 * The shop's analytics (Phase 5d) and the My shop hub's numbers. Read-only;
 * a sale is what the sales book counts: an order once it was collected
 * (`saleRecordedAt`) plus walk-in sales that weren't undone.
 */

const DAY = 86_400_000;
export const RANGES = [7, 30, 90] as const;
export type Range = (typeof RANGES)[number];

export type SourceKey = "feed" | "search" | "shop_page" | "other";

export interface SalesBar {
  /** First day of the bar, YYYY-MM-DD in Lusaka. */
  from: string;
  /** Last day of the bar (the same as `from` for a one-day bar). */
  to: string;
  total: number;
  count: number;
}

export interface TopProduct {
  id: string;
  name: string;
  photo: string | null;
  units: number;
  total: number;
  isService: boolean;
}

export interface ShopAnalytics {
  range: Range;
  from: string;
  to: string;
  sales: { total: number; change: number | null };
  orders: { count: number; change: number };
  viewers: { count: number; change: number | null };
  /** Share of the people who looked that ordered, in percent; null with no viewers. */
  orderedRate: number | null;
  bucket: "day" | "week";
  bars: SalesBar[];
  sources: { key: SourceKey; views: number }[];
  top: TopProduct[];
  notes: string[];
}

function change(now: number, before: number): number | null {
  if (before <= 0) return null;
  return Math.round(((now - before) / before) * 100);
}

const dayKey = (d: Date) => lusakaNow(d).date;
const weekday = (key: string) => new Date(`${key}T12:00:00+02:00`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "Africa/Lusaka" });
const shortDay = (key: string) => new Date(`${key}T12:00:00+02:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lusaka" }).replace(",", "");

/** Every sale in [from, to): collected orders and walk-ins, with their lines. */
async function salesIn(shopId: string, from: Date, to: Date) {
  const [orders, walkIns] = await Promise.all([
    prisma.order.findMany({
      where: { shopId, saleRecordedAt: { gte: from, lt: to } },
      select: { total: true, saleRecordedAt: true, items: { select: { productId: true, quantity: true, unitPrice: true } } },
    }),
    prisma.walkInSale.findMany({
      where: { shopId, undoneAt: null, createdAt: { gte: from, lt: to } },
      select: { total: true, createdAt: true, productId: true, quantity: true },
    }),
  ]);
  return [
    ...orders.map((o) => ({ at: o.saleRecordedAt as Date, total: Number(o.total), lines: o.items.map((i) => ({ productId: i.productId, units: i.quantity, total: Number(i.unitPrice) * i.quantity })) })),
    ...walkIns.map((w) => ({ at: w.createdAt, total: Number(w.total), lines: w.productId ? [{ productId: w.productId, units: w.quantity, total: Number(w.total) }] : [] })),
  ];
}

/**
 * People who looked at the shop or one of its products. Only signed-in
 * visitors can be told apart; the owner doesn't count.
 */
async function viewersIn(shopId: string, ownerId: string, from: Date, to: Date) {
  const [shopViews, productViews] = await Promise.all([
    prisma.shopActivityEvent.findMany({
      where: { shopId, eventType: "ShopProfileView", customerId: { not: null }, createdAt: { gte: from, lt: to } },
      distinct: ["customerId"],
      select: { customerId: true },
    }),
    prisma.productView.findMany({
      where: { product: { shopId }, userId: { not: null }, viewedAt: { gte: from, lt: to } },
      distinct: ["userId"],
      select: { userId: true },
    }),
  ]);
  const people = new Set<string>();
  for (const v of shopViews) if (v.customerId) people.add(v.customerId);
  for (const v of productViews) if (v.userId) people.add(v.userId);
  people.delete(ownerId);
  return people;
}

const SOURCE: Record<string, SourceKey> = { Feed: "feed", Search: "search", ShopPage: "shop_page", Direct: "other", Recommendation: "other" };

export async function shopAnalytics(ownerId: string, range: Range): Promise<ShopAnalytics | null> {
  const shop = await ownShop(ownerId);
  if (!shop) return null;
  const now = new Date();
  const end = new Date(lusakaMidnight(now).getTime() + DAY);
  const start = new Date(end.getTime() - range * DAY);
  const prevStart = new Date(start.getTime() - range * DAY);

  const [sales, prevSales, orders, prevOrders, viewers, prevViewers, buyers, sourceRows, viewedProducts, posts] = await Promise.all([
    salesIn(shop.id, start, end),
    salesIn(shop.id, prevStart, start),
    prisma.order.count({ where: { shopId: shop.id, createdAt: { gte: start, lt: end } } }),
    prisma.order.count({ where: { shopId: shop.id, createdAt: { gte: prevStart, lt: start } } }),
    viewersIn(shop.id, ownerId, start, end),
    viewersIn(shop.id, ownerId, prevStart, start),
    prisma.order.findMany({ where: { shopId: shop.id, createdAt: { gte: start, lt: end } }, distinct: ["customerId"], select: { customerId: true } }),
    prisma.productView.groupBy({ by: ["source"], where: { product: { shopId: shop.id }, viewedAt: { gte: start, lt: end }, OR: [{ userId: null }, { userId: { not: ownerId } }] }, _count: { _all: true } }),
    prisma.productView.groupBy({ by: ["productId"], where: { product: { shopId: shop.id }, viewedAt: { gte: start, lt: end }, OR: [{ userId: null }, { userId: { not: ownerId } }] }, _count: { _all: true } }),
    prisma.feedPost.findMany({ where: { authorId: ownerId, createdAt: { gte: start, lt: end } }, select: { createdAt: true, featuredUntil: true } }),
  ]);

  // Bars: one per day, or one per week for 90 days (the oldest week may be
  // short so the last bar always ends today).
  const bucket = range === 90 ? "week" : "day";
  const width = bucket === "week" ? 7 : 1;
  const bars: SalesBar[] = [];
  for (let to = end.getTime(); to > start.getTime(); to -= width * DAY) {
    const from = Math.max(start.getTime(), to - width * DAY);
    bars.unshift({ from: dayKey(new Date(from + DAY / 2)), to: dayKey(new Date(to - DAY / 2)), total: 0, count: 0 });
  }
  const byDay = new Map<string, { total: number; count: number }>();
  for (const s of sales) {
    const key = dayKey(s.at);
    const d = byDay.get(key) ?? { total: 0, count: 0 };
    d.total += s.total;
    d.count += 1;
    byDay.set(key, d);
    const bar = bars.find((b) => b.from <= key && key <= b.to);
    if (bar) {
      bar.total += s.total;
      bar.count += 1;
    }
  }

  // Top products by money taken.
  const units = new Map<string, { units: number; total: number }>();
  for (const s of sales)
    for (const l of s.lines) {
      const u = units.get(l.productId) ?? { units: 0, total: 0 };
      u.units += l.units;
      u.total += l.total;
      units.set(l.productId, u);
    }
  const topIds = [...units.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 5).map(([id]) => id);
  const viewedIds = viewedProducts.filter((v) => v._count._all >= 20).map((v) => v.productId);
  const products = await prisma.product.findMany({
    where: { id: { in: [...new Set([...topIds, ...viewedIds])] } },
    select: { id: true, name: true, imagesUrl: true, isService: true },
  });
  const productById = new Map(products.map((p) => [p.id, p]));
  const top: TopProduct[] = topIds.flatMap((id) => {
    const p = productById.get(id);
    const u = units.get(id);
    return p && u ? [{ id, name: p.name, photo: p.imagesUrl[0] ?? null, units: u.units, total: Math.round(u.total * 100) / 100, isService: p.isService }] : [];
  });

  const sourceCount = new Map<SourceKey, number>();
  for (const r of sourceRows) {
    const key = SOURCE[r.source] ?? "other";
    sourceCount.set(key, (sourceCount.get(key) ?? 0) + r._count._all);
  }
  const sources = (["feed", "search", "shop_page", "other"] as const)
    .map((key) => ({ key, views: sourceCount.get(key) ?? 0 }))
    .filter((s) => s.key !== "other" || s.views > 0);

  const salesTotal = sales.reduce((n, s) => n + s.total, 0);
  const prevTotal = prevSales.reduce((n, s) => n + s.total, 0);
  // Of the people who looked, how many ordered; buyers seen only signed out don't count.
  const ordered = buyers.filter((b) => viewers.has(b.customerId)).length;

  // What this means: only things the numbers above actually show.
  const notes: string[] = [];
  const days = [...byDay.entries()].filter(([, d]) => d.total > 0);
  if (days.length >= 2) {
    const [best, d] = days.sort((a, b) => b[1].total - a[1].total)[0];
    const sameDay = posts.filter((p) => dayKey(p.createdAt) === best);
    const posted = sameDay.some((p) => p.featuredUntil) ? " Your Featured post went out that day." : sameDay.length ? " You posted that day." : "";
    notes.push(`${range === 7 ? `${weekday(best)} was your best day` : `Your best day was ${shortDay(best)}`} (${formatMoney(d.total)}).${posted}`);
  }
  const looked = sources.reduce((n, s) => n + s.views, 0);
  const lead = [...sources].filter((s) => s.key !== "other").sort((a, b) => b.views - a.views)[0];
  if (lead && looked >= 10 && lead.views / looked >= 0.4) {
    notes.push(
      lead.key === "feed"
        ? "Most buyers find you in the feed. Post at least twice a week."
        : lead.key === "search"
          ? "Most buyers find you through search. Clear names and photos help."
          : "Most buyers find you on your shop page. Share its link.",
    );
  }
  const slow = viewedProducts
    .filter((v) => v._count._all >= 20 && (units.get(v.productId)?.units ?? 0) / v._count._all < 0.02)
    .sort((a, b) => b._count._all - a._count._all)[0];
  const slowName = slow && productById.get(slow.productId)?.name;
  if (slowName) notes.push(`${slow._count._all} people looked at ${slowName} but few ordered. Try a promotion or clearer photos.`);
  if (!sales.length) notes.push("Nothing sold in this time yet. A promotion or a New arrival post brings people in.");

  return {
    range,
    from: dayKey(new Date(start.getTime() + DAY / 2)),
    to: dayKey(now),
    sales: { total: salesTotal, change: change(salesTotal, prevTotal) },
    orders: { count: orders, change: orders - prevOrders },
    viewers: { count: viewers.size, change: change(viewers.size, prevViewers.size) },
    orderedRate: viewers.size ? Math.round((ordered / viewers.size) * 1000) / 10 : null,
    bucket,
    bars,
    sources,
    top,
    notes,
  };
}

export type Verification = "verified" | "in_review" | "info_requested" | "not_started" | "rejected" | "suspended";

export interface MyShopData {
  shop: {
    id: string;
    name: string;
    logo: string | null;
    cover: string | null;
    category: string | null;
    marketName: string | null;
    verification: Verification;
  };
  rating: number | null;
  reviews: number;
  followers: number;
  products: number;
  hidden: number;
  salesWeek: number;
  setup: { done: number; total: number };
  ideas: number;
}

/** The My shop hub: who the shop is, and one line for each place it leads. */
export async function myShopData(ownerId: string): Promise<MyShopData | null> {
  const shop = await ownShop(ownerId);
  if (!shop) return null;
  const end = new Date(lusakaMidnight().getTime() + DAY);
  const [extra, followers, products, hidden, week] = await Promise.all([
    prisma.shop.findUnique({ where: { id: shop.id }, select: { rating: true, totalReviews: true, specialties: true, searchableCategories: true, verificationDocuments: true, infoRequestedAt: true } }),
    prisma.shopFollow.count({ where: { shopId: shop.id, user: { status: "Active", role: { in: ["Customer", "ShopOwner"] } } } }),
    prisma.product.count({ where: { shopId: shop.id } }),
    prisma.product.count({ where: { shopId: shop.id, isAvailable: false } }),
    salesIn(shop.id, new Date(end.getTime() - 7 * DAY), end),
  ]);
  const [steps, smart] = await Promise.all([setupSteps(shop, products), smartIdeas(ownerId)]);
  // The same rule as the Verify page; photos saved but not sent are "not started".
  const state = verifyStateOf({ status: shop.status, verificationDocuments: extra?.verificationDocuments ?? null, infoRequestedAt: extra?.infoRequestedAt ?? null });
  const verification: Verification = state === "editing" ? "not_started" : state;
  return {
    shop: {
      id: shop.id,
      name: shop.name,
      logo: shop.profileImageUrl,
      cover: shop.coverImageUrl,
      category: mainCategory(extra?.specialties ?? [], extra?.searchableCategories),
      marketName: shop.location?.name ?? null,
      verification,
    },
    rating: extra?.rating === null || extra?.rating === undefined || !extra.totalReviews ? null : Number(extra.rating),
    reviews: extra?.totalReviews ?? 0,
    followers,
    products,
    hidden,
    salesWeek: week.reduce((n, s) => n + s.total, 0),
    setup: { done: steps.filter((s) => s.done).length, total: steps.length },
    ideas: smart?.ideas.length ?? 0,
  };
}

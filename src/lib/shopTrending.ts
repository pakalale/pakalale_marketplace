import { prisma } from "@/lib/prisma";
import { LIVE_SHOP } from "@/lib/discover";

export interface TrendRow {
  name: string;
  slug: string;
  /** Pieces sold this week across the market (Pakalale orders and walk-in sales). */
  sold: number;
  /** Against the week before; null when nothing sold then. */
  change: number | null;
  /** The owner's shop lists something in this category. */
  mine: boolean;
}

// One competitor's sales must never be readable from the list.
const MIN_SHOPS = 3;

/**
 * What sells in a market this week, by top-level category. A category shows
 * only when at least 3 live shops in the market list products in it, so a row
 * is always several shops' numbers together.
 */
export async function marketTrending(locationId: string, shopId: string, weekStart: Date, prevWeekStart: Date): Promise<TrendRow[]> {
  const inMarket = { locationId, ...LIVE_SHOP };
  const [categories, listed, ordered, walkIn] = await Promise.all([
    prisma.category.findMany({ where: { isActive: true }, select: { id: true, name: true, slug: true, parentId: true } }),
    prisma.product.findMany({
      where: { isAvailable: true, categoryId: { not: null }, shop: inMarket },
      distinct: ["shopId", "categoryId"],
      select: { shopId: true, categoryId: true },
    }),
    prisma.orderItem.findMany({
      where: { order: { shop: inMarket, status: { not: "Cancelled" }, createdAt: { gte: prevWeekStart } }, product: { categoryId: { not: null } } },
      select: { quantity: true, product: { select: { categoryId: true } }, order: { select: { createdAt: true } } },
    }),
    prisma.walkInSale.findMany({
      where: { shop: inMarket, undoneAt: null, createdAt: { gte: prevWeekStart }, product: { categoryId: { not: null } } },
      select: { quantity: true, createdAt: true, product: { select: { categoryId: true } } },
    }),
  ]);

  const byId = new Map(categories.map((c) => [c.id, c]));
  // Subcategories count towards their top-level category.
  const topOf = (id: string | null | undefined) => {
    let c = id ? byId.get(id) : undefined;
    while (c?.parentId && byId.get(c.parentId)) c = byId.get(c.parentId);
    return c;
  };

  const rows = new Map<string, { shops: Set<string>; sold: number; before: number; mine: boolean }>();
  const row = (id: string) => {
    let r = rows.get(id);
    if (!r) rows.set(id, (r = { shops: new Set(), sold: 0, before: 0, mine: false }));
    return r;
  };
  for (const p of listed) {
    const top = topOf(p.categoryId);
    if (!top) continue;
    const r = row(top.id);
    r.shops.add(p.shopId);
    if (p.shopId === shopId) r.mine = true;
  }
  const count = (categoryId: string | null | undefined, quantity: number, at: Date) => {
    const top = topOf(categoryId);
    if (!top) return;
    const r = row(top.id);
    if (at >= weekStart) r.sold += quantity;
    else r.before += quantity;
  };
  ordered.forEach((i) => count(i.product.categoryId, i.quantity, i.order.createdAt));
  walkIn.forEach((w) => count(w.product?.categoryId, w.quantity, w.createdAt));

  return [...rows.entries()]
    .filter(([, r]) => r.shops.size >= MIN_SHOPS && r.sold > 0)
    .sort((a, b) => b[1].sold - a[1].sold)
    .slice(0, 4)
    .map(([id, r]) => {
      const c = byId.get(id)!;
      return { name: c.name, slug: c.slug, sold: r.sold, change: r.before > 0 ? Math.round(((r.sold - r.before) / r.before) * 100) : null, mine: r.mine };
    });
}

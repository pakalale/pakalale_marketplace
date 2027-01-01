import { prisma } from "@/lib/prisma";
import { ownShop } from "@/lib/shopHome";
import { countsStock } from "@/lib/stockCount";

/**
 * Smart products (Phase 5e): ideas worked out from the shop's own sales,
 * stock and views, and from what signed-in buyers searched for in its
 * market. Worked out each time the page opens; every number in an idea is a
 * count from those rows, never a guess.
 */

const DAY = 86_400_000;

export type IdeaKind = "restock" | "soldout" | "promote" | "search";

export interface Idea {
  /** Stable, so "Not now" can hide it: kind plus the product or the search. */
  id: string;
  kind: IdeaKind;
  title: string;
  text: string;
  action: { label: string; href: string };
}

const weeksWord = (w: number) => (w < 1 ? "less than a week" : w < 2 ? "about a week" : `under ${Math.ceil(w)} weeks`);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Lowercase words of 3+ letters, so "Graduation photos!" matches "graduation photo". */
function words(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .map((w) => w.replace(/s$/, ""));
}

export async function smartIdeas(ownerId: string): Promise<{ ideas: Idea[]; marketName: string | null } | null> {
  const shop = await ownShop(ownerId);
  if (!shop) return null;
  const now = Date.now();
  const weekAgo = new Date(now - 7 * DAY);
  const monthAgo = new Date(now - 28 * DAY);

  const [products, orderUnits, walkInUnits, weekViews, monthViews, searches] = await Promise.all([
    prisma.product.findMany({
      where: { shopId: shop.id },
      select: { id: true, name: true, description: true, stock: true, isService: true, trackStock: true, isAvailable: true, category: true },
    }),
    prisma.orderItem.groupBy({ by: ["productId"], where: { order: { shopId: shop.id, saleRecordedAt: { gte: monthAgo }, status: { not: "Cancelled" } } }, _sum: { quantity: true } }),
    prisma.walkInSale.groupBy({ by: ["productId"], where: { shopId: shop.id, undoneAt: null, createdAt: { gte: monthAgo }, productId: { not: null } }, _sum: { quantity: true } }),
    prisma.productView.groupBy({ by: ["productId"], where: { product: { shopId: shop.id }, viewedAt: { gte: weekAgo }, OR: [{ userId: null }, { userId: { not: ownerId } }] }, _count: { _all: true } }),
    prisma.productView.groupBy({ by: ["productId"], where: { product: { shopId: shop.id }, viewedAt: { gte: monthAgo }, OR: [{ userId: null }, { userId: { not: ownerId } }] }, _count: { _all: true } }),
    shop.locationId
      ? prisma.searchHistory.findMany({ where: { locationId: shop.locationId, timestamp: { gte: weekAgo }, userId: { not: ownerId } }, select: { query: true, userId: true }, take: 2000 })
      : Promise.resolve([]),
  ]);

  const sold = new Map<string, number>();
  for (const r of [...orderUnits, ...walkInUnits]) if (r.productId) sold.set(r.productId, (sold.get(r.productId) ?? 0) + (r._sum.quantity ?? 0));
  const viewsWeek = new Map(weekViews.map((v) => [v.productId, v._count._all]));
  const viewsMonth = new Map(monthViews.map((v) => [v.productId, v._count._all]));
  const ideas: Idea[] = [];

  for (const p of products) {
    if (!countsStock(p) || !p.isAvailable) continue;
    const perWeek = (sold.get(p.id) ?? 0) / 4;
    if (p.stock > 0 && perWeek >= 1 && p.stock / perWeek < 3) {
      ideas.push({
        id: `restock:${p.id}`,
        kind: "restock",
        title: `Restock ${p.name}`,
        text: `Only ${p.stock} left. You sell about ${Math.round(perWeek)} a week, so you have ${weeksWord(p.stock / perWeek)}.`,
        action: { label: "Update stock", href: `/shop/products/${p.id}` },
      });
    }
    const looked = viewsWeek.get(p.id) ?? 0;
    if (p.stock <= 0 && looked > 0) {
      ideas.push({
        id: `soldout:${p.id}`,
        kind: "soldout",
        title: `${p.name} is sold out`,
        text: `${plural(looked, "person", "people")} looked at it this week. Add stock, or hide it until you do.`,
        action: { label: "Add stock", href: `/shop/products/${p.id}` },
      });
    }
  }

  // Many people open it but few order: worth a promotion or better photos.
  const promote = products
    .filter((p) => p.isAvailable && (viewsMonth.get(p.id) ?? 0) >= 20)
    .map((p) => ({ p, views: viewsMonth.get(p.id) ?? 0, units: sold.get(p.id) ?? 0 }))
    .filter((x) => x.units / x.views < 0.05)
    .sort((a, b) => b.views - a.views)
    .slice(0, 2);
  for (const { p, views, units } of promote) {
    ideas.push({
      id: `promote:${p.id}`,
      kind: "promote",
      title: `Try a promotion on ${p.name}`,
      text: `${views} views in 4 weeks and ${plural(units, p.isService ? "booking" : "sale")}. A small discount or clearer photos may help.`,
      action: { label: "Make a promotion", href: "/shop?post=promotion" },
    });
  }

  // What buyers in the shop's market searched for that the shop doesn't sell.
  // Counted once per person, so one person searching ten times isn't ten.
  const shopWords = new Set(products.flatMap((p) => words(`${p.name} ${p.category ?? ""}`)));
  const asked = new Map<string, { query: string; people: Set<string> }>();
  for (const s of searches) {
    const key = words(s.query).join(" ");
    if (!key) continue;
    const entry = asked.get(key) ?? { query: s.query.trim().toLowerCase(), people: new Set<string>() };
    entry.people.add(s.userId);
    asked.set(key, entry);
  }
  const wanted = [...asked.entries()]
    .filter(([key, e]) => e.people.size >= 3 && !key.split(" ").some((w) => shopWords.has(w)))
    .sort((a, b) => b[1].people.size - a[1].people.size)
    .slice(0, 2);
  for (const [key, e] of wanted) {
    ideas.push({
      id: `search:${key}`,
      kind: "search",
      title: `People are searching “${e.query}”`,
      text: `${plural(e.people.size, "person", "people")} searched for it${shop.location?.name ? ` near ${shop.location.name}` : ""} this week. You don't have a product for it yet.`,
      action: { label: "Add a product", href: "/shop/products/new" },
    });
  }

  return { ideas, marketName: shop.location?.name ?? null };
}

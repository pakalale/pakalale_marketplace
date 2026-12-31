import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getShopsAvailability } from "@/lib/shopAvailability";
import { correctSpelling } from "@/lib/spelling";
import {
  LIVE_SHOP,
  PRODUCT_CARD_SELECT,
  activePromotions,
  categoryWithChildren,
  searchWords,
  toDiscoverProduct,
  withPhotoDetails,
  type DiscoverProduct,
} from "@/lib/discover";

/**
 * Products for search, a category page or Deals, with the filters the design
 * shows (market, price, in stock, verified shops, on sale) and the market
 * counts for the filter panel.
 *
 * The catalogue is small, so up to CANDIDATES matching rows are read and the
 * price rules (promotions) and ranking are applied here. When shops list more
 * than that, move ranking into SQL.
 */
const CANDIDATES = 600;
const SORTS = ["best", "newest", "price_asc", "price_desc", "ending"] as const;
type Sort = (typeof SORTS)[number];
const UUID = /^[0-9a-f-]{36}$/i;

const LUSAKA_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lusaka" });

function num(value: string | null) {
  if (value === null || value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function bestScore(p: DiscoverProduct, words: string[], q: string) {
  const name = p.name.toLowerCase();
  let score = 0;
  if (q && name.startsWith(q)) score += 8;
  if (q && name.includes(q)) score += 5;
  for (const w of words) if (name.includes(w)) score += 3;
  if (p.stock > 0 || p.isService) score += 2;
  return score + Math.min(3, p.soldCount / 10);
}

export async function GET(request: NextRequest) {
  try {
    const params = new URL(request.url).searchParams;
    let q = (params.get("q") ?? "").trim().toLowerCase().slice(0, 80);
    let words = searchWords(q);
    const categorySlug = params.get("category");
    // One shop's products (its storefront).
    const shopParam = params.get("shop") ?? "";
    const shopId = UUID.test(shopParam) ? shopParam : null;
    // Everyone else's, after a search inside this shop found nothing.
    const notShop = params.get("notShop") ?? "";
    const markets = (params.get("markets") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const min = num(params.get("min"));
    const max = num(params.get("max"));
    const inStock = params.get("inStock") === "1";
    const verified = params.get("verified") === "1";
    const onSale = params.get("onSale") === "1";
    const dealsOnly = params.get("deals") === "1";
    // Particular products, in the order given (the empty cart's "You looked at these").
    const ids = (params.get("ids") ?? "").split(",").filter((id) => UUID.test(id)).slice(0, 12);
    // Deals' "Ending soon": promotions that end within two days.
    const endingSoon = params.get("endingSoon") === "1";
    const requestedSort = params.get("sort") as Sort | null;
    const sort: Sort = requestedSort && SORTS.includes(requestedSort) ? requestedSort : dealsOnly ? "ending" : q ? "best" : "newest";
    const page = Math.max(1, Number.parseInt(params.get("page") ?? "1", 10) || 1);
    const limit = Math.min(48, Math.max(1, Number.parseInt(params.get("limit") ?? "24", 10) || 24));

    const category = categorySlug ? await categoryWithChildren(categorySlug) : null;
    if (categorySlug && !category) return NextResponse.json({ error: "Category not found" }, { status: 404 });

    const whereFor = (words: string[]): Prisma.ProductWhereInput => ({
      isAvailable: true,
      shop: { ...LIVE_SHOP, ...(verified ? { status: "Verified" } : {}) },
      ...(shopId ? { shopId } : UUID.test(notShop) ? { shopId: { not: notShop } } : {}),
      ...(ids.length ? { id: { in: ids } } : {}),
      // Deals filter by category after counting deals per category (below), so
      // the chips keep every category with deals while one is picked.
      ...(category && !dealsOnly ? { categoryId: { in: category.ids } } : {}),
      ...(words.length
        ? {
            AND: words.map((w) => ({
              OR: [
                { name: { contains: w, mode: "insensitive" } },
                { description: { contains: w, mode: "insensitive" } },
                { brand: { contains: w, mode: "insensitive" } },
                { category: { contains: w, mode: "insensitive" } },
                { tags: { has: w } },
                // Inside one shop its name would match everything it sells.
                ...(shopId ? [] : [{ shop: { name: { contains: w, mode: "insensitive" as const } } }]),
                { categoryRef: { OR: [{ name: { contains: w, mode: "insensitive" } }, { searchWords: { has: w } }] } },
              ],
            })),
          }
        : {}),
    });
    const find = (words: string[]) => prisma.product.findMany({ where: whereFor(words), select: PRODUCT_CARD_SELECT, orderBy: { createdAt: "desc" }, take: CANDIDATES });

    let rows = await find(words);
    // Nothing at all: a misspelled word may be why. Show what the right spelling finds, and say so.
    let corrected: { from: string; to: string } | null = null;
    const fixed = words.length && !rows.length ? await correctSpelling(words) : null;
    if (fixed) {
      const found = await find(fixed);
      if (found.length) {
        corrected = { from: q, to: fixed.join(" ") };
        rows = found;
        words = fixed;
        q = corrected.to;
      }
    }
    const [promos, availability] = await Promise.all([
      activePromotions(rows.map((r) => r.id)),
      getShopsAvailability([...new Set(rows.map((r) => r.shop.id))]),
    ]);

    // Every filter except the market one, so the market counts say what each box would add.
    let list = rows
      .filter((r) => availability.get(r.shop.id)?.trading !== false)
      .map((r) => toDiscoverProduct(r, promos.get(r.id)))
      .filter((p) => (min === null || p.price >= min) && (max === null || p.price <= max))
      .filter((p) => !inStock || p.isService || p.stock > 0)
      .filter((p) => !(onSale || dealsOnly) || p.wasPrice !== null)
      .filter((p) => !endingSoon || (p.endsAt !== null && new Date(p.endsAt).getTime() - Date.now() < 48 * 3_600_000));

    let dealCategories: { slug: string; name: string; count: number }[] | undefined;
    if (dealsOnly) {
      const counts = new Map<string, { slug: string; name: string; count: number }>();
      const kept = new Set(list.map((p) => p.id));
      for (const r of rows) {
        if (!kept.has(r.id)) continue;
        const top = r.categoryRef?.parent ?? r.categoryRef;
        if (!top || top.slug === "other") continue;
        const entry = counts.get(top.slug) ?? { slug: top.slug, name: top.name, count: 0 };
        entry.count += 1;
        counts.set(top.slug, entry);
      }
      dealCategories = [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
      if (category) {
        const ids = new Set(category.ids);
        const inCategory = new Set(rows.filter((r) => r.categoryId && ids.has(r.categoryId)).map((r) => r.id));
        list = list.filter((p) => inCategory.has(p.id));
      }
    }

    const marketCounts = new Map<string, { slug: string; name: string; count: number }>();
    for (const p of list) {
      if (!p.marketSlug || !p.marketName) continue;
      const entry = marketCounts.get(p.marketSlug) ?? { slug: p.marketSlug, name: p.marketName, count: 0 };
      entry.count += 1;
      marketCounts.set(p.marketSlug, entry);
    }
    if (markets.length) list = list.filter((p) => p.marketSlug && markets.includes(p.marketSlug));

    const byNewest = (a: DiscoverProduct, b: DiscoverProduct) => b.createdAt.localeCompare(a.createdAt);
    if (sort === "newest") list.sort(byNewest);
    if (sort === "price_asc") list.sort((a, b) => a.price - b.price);
    if (sort === "price_desc") list.sort((a, b) => b.price - a.price);
    if (sort === "ending") list.sort((a, b) => (a.endsAt ?? "9999").localeCompare(b.endsAt ?? "9999") || byNewest(a, b));
    if (sort === "best") {
      const scored = new Map(list.map((p) => [p.id, bestScore(p, words, q)]));
      list.sort((a, b) => scored.get(b.id)! - scored.get(a.id)! || byNewest(a, b));
    }

    if (ids.length) list.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));

    const today = LUSAKA_DAY.format(new Date());
    const total = list.length;
    return NextResponse.json({
      products: await withPhotoDetails(list.slice((page - 1) * limit, page * limit)),
      total,
      page,
      totalPages: Math.ceil(total / limit),
      sort,
      corrected,
      shopCount: new Set(list.map((p) => p.shopId)).size,
      marketCount: new Set(list.map((p) => p.marketSlug).filter(Boolean)).size,
      endingToday: list.filter((p) => p.endsAt && LUSAKA_DAY.format(new Date(p.endsAt)) === today).length,
      dealCategories,
      markets: [...marketCounts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
      category: category
        ? { name: category.name, slug: category.slug, parent: category.parent, children: category.children.map(({ name, slug }) => ({ name, slug })) }
        : null,
    });
  } catch (error) {
    console.error("Discover products error:", error);
    return NextResponse.json({ error: "Couldn't load products" }, { status: 500 });
  }
}

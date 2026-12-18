import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCached, setCache } from "@/lib/cache";
import { LIVE_SHOP } from "@/lib/discover";

/**
 * Top-level categories with how many products are listed in each (their
 * subcategories included). Empty categories are left out: a tile that leads
 * to nothing wastes a tap.
 */
export async function GET() {
  try {
    const cached = getCached("discover:categories");
    if (cached) return NextResponse.json(cached);
    const [categories, counts] = await Promise.all([
      prisma.category.findMany({
        where: { isActive: true },
        orderBy: { position: "asc" },
        select: { id: true, name: true, slug: true, parentId: true },
      }),
      prisma.product.groupBy({
        by: ["categoryId"],
        where: { isAvailable: true, categoryId: { not: null }, shop: LIVE_SHOP },
        _count: { _all: true },
      }),
    ]);
    const countOf = new Map(counts.map((c) => [c.categoryId, c._count._all]));
    const top = categories
      .filter((c) => !c.parentId)
      .map((c) => {
        const children = categories.filter((k) => k.parentId === c.id);
        const productCount = (countOf.get(c.id) ?? 0) + children.reduce((sum, k) => sum + (countOf.get(k.id) ?? 0), 0);
        return { name: c.name, slug: c.slug, productCount };
      })
      .filter((c) => c.productCount > 0);
    const result = { categories: top };
    setCache("discover:categories", result, 60_000);
    return NextResponse.json(result);
  } catch (error) {
    console.error("Discover categories error:", error);
    return NextResponse.json({ error: "Couldn't load categories" }, { status: 500 });
  }
}

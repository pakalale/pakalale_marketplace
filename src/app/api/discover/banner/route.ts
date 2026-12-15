import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCached, setCache } from "@/lib/cache";

/**
 * The admin's live banner for a page (correction 3: top of Deals and of the
 * home feed). A banner is live while published and between its start and end.
 * Banners aimed at categories or markets show only there; one with no targets
 * shows everywhere. The one ending soonest wins.
 */
export async function GET(request: NextRequest) {
  try {
    const params = new URL(request.url).searchParams;
    const categorySlug = params.get("category");
    const cacheKey = `banner:${categorySlug ?? ""}`;
    const cached = getCached(cacheKey);
    if (cached) return NextResponse.json(cached);

    const now = new Date();
    const categoryId = categorySlug
      ? (await prisma.category.findUnique({ where: { slug: categorySlug }, select: { id: true } }))?.id ?? null
      : null;
    const banner = await prisma.banner.findFirst({
      where: {
        status: "Published",
        // Market-targeted banners wait until pages know the viewer's market.
        locationIds: { isEmpty: true },
        startsAt: { lte: now },
        endsAt: { gt: now },
        OR: [{ categoryIds: { isEmpty: true } }, ...(categoryId ? [{ categoryIds: { has: categoryId } }] : [])],
      },
      orderBy: { endsAt: "asc" },
      select: { id: true, title: true, subtitle: true, endsAt: true },
    });
    const result = { banner };
    setCache(cacheKey, result, 30_000);
    return NextResponse.json(result);
  } catch (error) {
    console.error("Discover banner error:", error);
    return NextResponse.json({ error: "Couldn't load the banner" }, { status: 500 });
  }
}

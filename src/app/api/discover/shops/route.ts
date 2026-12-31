import { NextRequest, NextResponse } from "next/server";
import { LIVE_SHOP, searchWords } from "@/lib/discover";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { SHOP_CARD_SELECT, shopSearchWhere, toShopHits } from "@/lib/shopCards";

const PAGE_SIZE = 24;

/**
 * Every live shop, for the Shops page. The first page also carries the shops
 * the visitor follows; the rest put their own market first, then verified
 * shops, then the best rated.
 */
export async function GET(request: NextRequest) {
  try {
    const params = new URL(request.url).searchParams;
    const page = Math.max(1, Math.floor(Number(params.get("page"))) || 1);
    const words = searchWords((params.get("q") ?? "").trim().slice(0, 80));
    const session = await getSessionUser(request);

    const [viewer, follows, all] = await Promise.all([
      session ? prisma.user.findUnique({ where: { id: session.id }, select: { location: true } }) : null,
      session ? prisma.shopFollow.findMany({ where: { userId: session.id }, orderBy: { createdAt: "desc" }, select: { shopId: true } }) : [],
      // Only what the order needs; the cards are loaded for one page at a time.
      prisma.shop.findMany({
        where: { ...LIVE_SHOP, AND: shopSearchWhere(words) },
        select: { id: true, name: true, status: true, ratingScore: true, location: { select: { slug: true } } },
      }),
    ]);

    const live = new Set(all.map((s) => s.id));
    const followedIds = follows.map((f) => f.shopId).filter((id) => live.has(id));
    const followed = new Set(followedIds);
    const rest = all
      .filter((s) => !followed.has(s.id))
      .sort(
        (a, b) =>
          Number(!!viewer?.location && b.location?.slug === viewer.location) - Number(!!viewer?.location && a.location?.slug === viewer.location) ||
          Number(b.status === "Verified") - Number(a.status === "Verified") ||
          Number(b.ratingScore ?? 0) - Number(a.ratingScore ?? 0) ||
          a.name.localeCompare(b.name) ||
          a.id.localeCompare(b.id)
      );
    const pageIds = rest.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((s) => s.id);
    const wanted = page === 1 ? [...followedIds, ...pageIds] : pageIds;
    const rows = new Map((await prisma.shop.findMany({ where: { id: { in: wanted } }, select: SHOP_CARD_SELECT })).map((r) => [r.id, r]));
    const hits = await toShopHits(wanted.flatMap((id) => rows.get(id) ?? []), session?.id ?? null);

    return NextResponse.json({
      following: hits.filter((s) => followed.has(s.id)),
      shops: hits.filter((s) => !followed.has(s.id)),
      hasMore: rest.length > page * PAGE_SIZE,
    });
  } catch (error) {
    console.error("Discover shops error:", error);
    return NextResponse.json({ error: "Couldn't load shops" }, { status: 500 });
  }
}

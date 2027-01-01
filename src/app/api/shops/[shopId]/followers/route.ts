import { NextRequest, NextResponse } from "next/server";
import { LIVE_SHOP } from "@/lib/discover";
import { prisma } from "@/lib/prisma";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

export async function GET(request: NextRequest, { params }: { params: Promise<{ shopId: string }> }) {
  try {
    const { shopId } = await params;
    if (!UUID_PATTERN.test(shopId)) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    const cursor = request.nextUrl.searchParams.get("cursor");
    if (cursor && !UUID_PATTERN.test(cursor)) return NextResponse.json({ error: "Invalid follower cursor" }, { status: 400 });
    const requestedLimit = Number.parseInt(request.nextUrl.searchParams.get("limit") ?? String(DEFAULT_LIMIT), 10);
    const limit = Number.isFinite(requestedLimit) ? Math.min(MAX_LIMIT, Math.max(1, requestedLimit)) : DEFAULT_LIMIT;

    const shop = await prisma.shop.findFirst({ where: { id: shopId, ...LIVE_SHOP }, select: { id: true } });
    if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });

    const rows = await prisma.shopFollow.findMany({
      where: { shopId, user: { status: "Active", role: { in: ["Customer", "ShopOwner"] } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: {
        id: true,
        user: { select: { firstName: true, lastName: true, avatarUrl: true } },
      },
    });
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    return NextResponse.json(
      {
        followers: page.map(({ id, user }) => ({
          id,
          name: `${user.firstName} ${user.lastName}`.trim() || "Pakalale member",
          avatar: user.avatarUrl,
        })),
        nextCursor: hasMore ? page.at(-1)?.id ?? null : null,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Shop followers error:", error);
    return NextResponse.json({ error: "Couldn't load this shop's followers" }, { status: 500 });
  }
}
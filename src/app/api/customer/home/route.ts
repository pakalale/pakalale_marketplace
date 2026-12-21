import { NextRequest, NextResponse } from "next/server";
import { loadBuyerOrders } from "@/lib/buyerOrders";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";

// A followed shop counts as having news for this long after it posts.
const NEW_FOR_MS = 48 * 3_600_000;
const DONE = new Set(["completed", "delivered", "cancelled"]);

/**
 * The signed-in customer's home: the order still on its way (the newest one,
 * if several) and the shops they follow, those with fresh posts first.
 */
export async function GET(request: NextRequest) {
  const user = await getSessionUser(request);
  if (!user) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
  try {
    const since = new Date(Date.now() - NEW_FOR_MS);
    const [orders, follows] = await Promise.all([
      loadBuyerOrders(user.id),
      prisma.shopFollow.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 30,
        select: {
          shop: {
            select: {
              id: true,
              name: true,
              profileImageUrl: true,
              owner: { select: { feedPosts: { where: { createdAt: { gte: since } }, select: { id: true }, take: 1 } } },
            },
          },
        },
      }),
    ]);
    const following = follows
      .map(({ shop }) => ({ id: shop.id, name: shop.name, logo: shop.profileImageUrl, hasNew: shop.owner.feedPosts.length > 0 }))
      .sort((a, b) => Number(b.hasNew) - Number(a.hasNew));
    return NextResponse.json({ order: orders.find((o) => !DONE.has(o.status)) ?? null, following });
  } catch (error) {
    console.error("Customer home error:", error);
    return NextResponse.json({ error: "Couldn't load your home" }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { invalidateCache } from "@/lib/cache";
import { createNotification } from "@/lib/notifications";
import { broadcastToUser } from "@/lib/realtime/server";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type Context = { params: Promise<{ shopId: string }> };

async function guard(request: NextRequest, params: Context["params"]) {
  const session = await getSessionUser(request);
  if (!session) return { response: NextResponse.json({ error: "Sign in to follow shops", code: "AUTH_REQUIRED" }, { status: 401 }) };
  const { shopId } = await params;
  if (!UUID_PATTERN.test(shopId)) return { response: NextResponse.json({ error: "Shop not found" }, { status: 404 }) };
  return { session, shopId };
}

/** Follow a shop: its posts come first in this person's feed. */
export async function POST(request: NextRequest, { params }: Context) {
  const auth = await guard(request, params);
  if ("response" in auth) return auth.response;
  try {
    const shop = await prisma.shop.findUnique({ where: { id: auth.shopId }, select: { id: true, ownerId: true } });
    if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    if (shop.ownerId === auth.session.id) return NextResponse.json({ error: "You can't follow your own shop" }, { status: 400 });
    const follower = await prisma.user.findUnique({ where: { id: auth.session.id }, select: { firstName: true, lastName: true } });
    const followerName = follower ? `${follower.firstName ?? ""} ${follower.lastName ?? ""}`.trim() || "Someone" : "Someone";
    const following = await prisma.shopFollow.findUnique({ where: { userId_shopId: { userId: auth.session.id, shopId: auth.shopId } }, select: { userId: true } });
    await prisma.shopFollow.upsert({
      where: { userId_shopId: { userId: auth.session.id, shopId: auth.shopId } },
      create: { userId: auth.session.id, shopId: auth.shopId },
      update: {},
    });
    // Tell the shop, but only once a day: tapping Follow on and off mustn't fill its alerts.
    const message = `${followerName} started following your shop.`;
    const told = following
      ? 1
      : await prisma.notification.count({ where: { userId: shop.ownerId, type: "FollowedShop", message, createdAt: { gt: new Date(Date.now() - 86_400_000) } } });
    if (!told) await createNotification({ userId: shop.ownerId, type: "followed_shop", title: "New follower", message, actionUrl: `/s/${auth.shopId}` });
    invalidateCache("feed:");
    return NextResponse.json({ following: true });
  } catch (error) {
    console.error("Follow shop error:", error);
    return NextResponse.json({ error: "Couldn't follow the shop" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  const auth = await guard(request, params);
  if ("response" in auth) return auth.response;
  try {
    await prisma.shopFollow.deleteMany({ where: { userId: auth.session.id, shopId: auth.shopId } });
    invalidateCache("feed:");
    return NextResponse.json({ following: false });
  } catch (error) {
    console.error("Unfollow shop error:", error);
    return NextResponse.json({ error: "Couldn't unfollow the shop" }, { status: 500 });
  }
}

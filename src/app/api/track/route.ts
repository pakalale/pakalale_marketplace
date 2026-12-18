import { NextRequest, NextResponse } from "next/server";
import { FeedEventType, Prisma, ProductViewSource } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { recordShopActivityEvent } from "@/lib/shopActivity";
import { lusakaNow } from "@/lib/openingHours";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VIEW_SOURCE: Record<string, ProductViewSource> = {
  search: ProductViewSource.Search,
  feed: ProductViewSource.Feed,
  shop_page: ProductViewSource.ShopPage,
  direct: ProductViewSource.Direct,
  recommendation: ProductViewSource.Recommendation,
};

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { type, targetId, source } = body;

    if (!type || !targetId) {
      return NextResponse.json({ error: "type and targetId are required" }, { status: 400 });
    }

    if (typeof targetId !== "string" || !UUID_PATTERN.test(targetId)) {
      return NextResponse.json({ error: "Invalid targetId" }, { status: 400 });
    }
    const session = await getSessionUser(request);
    const userId = session?.id;

    switch (type) {
      case "product_view": {
        const viewSource = typeof source === "string" ? VIEW_SOURCE[source] || ProductViewSource.Direct : ProductViewSource.Direct;
        await prisma.$transaction(async (tx) => {
          const updated = await tx.product.updateMany({ where: { id: targetId }, data: { views: { increment: 1 } } });
          if (!updated.count) return;
          await tx.productView.create({
            data: { productId: targetId, userId, source: viewSource },
          });
        });
        break;
      }

      case "shop_view": {
        if (!userId) break;
        const shop = await prisma.shop.findUnique({ where: { id: targetId }, select: { id: true, ownerId: true } });
        if (!shop || shop.ownerId === userId) break;
        // One view per person per day, so the shop home can say how many
        // people looked this week and compare it with the week before.
        void recordShopActivityEvent({ eventType: "shop_profile_view", shopId: shop.id, customerId: userId, source: "other", idempotencyKey: `shop_profile_view:${shop.id}:${userId}:${lusakaNow().date}` });
        await prisma.$transaction(async (tx) => {
          const inserted = await tx.shopView.createMany({
            data: [{ shopId: shop.id, visitorId: userId }],
            skipDuplicates: true,
          });
          if (inserted.count === 1) {
            await tx.shop.update({ where: { id: shop.id }, data: { totalViews: { increment: 1 } } });
          } else {
            await tx.shopView.update({
              where: { shopId_visitorId: { shopId: shop.id, visitorId: userId } },
              data: { lastViewedAt: new Date() },
            });
          }
        });
        break;
      }

      case "feed_view": {
        // One view per person per post: it answers "seen by how many people"
        // (the Looking-for page) without a row for every scroll past.
        if (userId) {
          const seen = await prisma.feedEvent.findFirst({ where: { postId: targetId, eventType: FeedEventType.View, userId }, select: { id: true } });
          if (!seen) {
            const post = await prisma.feedPost.findUnique({ where: { id: targetId }, select: { id: true } });
            if (post) await prisma.feedEvent.create({ data: { userId, postId: targetId, eventType: FeedEventType.View } });
          }
        }
        break;
      }

      case "feed_click": {
        if (userId) {
          const metadata = body.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata)
            ? body.metadata as Prisma.InputJsonValue
            : Prisma.JsonNull;
          await prisma.feedEvent.create({
            data: { userId, postId: targetId, eventType: FeedEventType.Click, metadata },
          });
        }
        break;
      }

      case "feed_share": {
        // Increment share count and remember signed-in sharers for the shares list.
        await prisma.$transaction(async (tx) => {
          const updated = await tx.feedPost.updateMany({ where: { id: targetId }, data: { shares: { increment: 1 } } });
          if (!updated.count) return;
          if (userId) {
            await tx.feedPostShare.upsert({
              where: { postId_userId: { postId: targetId, userId } },
              create: { postId: targetId, userId },
              update: {},
            });
            await tx.feedEvent.create({
              data: { userId, postId: targetId, eventType: FeedEventType.Share },
            });
          }
        });
        break;
      }

      default:
        return NextResponse.json({ error: "Invalid track type" }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Track POST error:", error);
    return NextResponse.json({ success: true }); // Silent fail — tracking should never block UX
  }
}

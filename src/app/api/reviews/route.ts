import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { invalidateCache } from "@/lib/cache";
import { createNotification } from "@/lib/notifications";
import { averageRating, ratingScore } from "@/lib/rating";
import { refreshProductRatings } from "@/lib/productRatings";
import { isLowRating, reviewTagLabels, reviewTagsFor } from "@/lib/reviewTags";
import { broadcastToUser } from "@/lib/realtime/server";
import { userTopic } from "@/lib/realtime/topics";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const isStars = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 5;

/** The stars for each item, or null if the list is not one. */
function readItems(value: unknown): { productId: string; rating: number }[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 200) return null;
  const items = new Map<string, number>();
  for (const row of value) {
    const { productId, rating } = (row ?? {}) as Record<string, unknown>;
    if (typeof productId !== "string" || !UUID_PATTERN.test(productId) || !isStars(rating)) return null;
    items.set(productId, rating);
  }
  return [...items].map(([productId, rating]) => ({ productId, rating }));
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const shopId = searchParams.get("shopId");
    const productId = searchParams.get("productId");
    const requestedPage = Number.parseInt(searchParams.get("page") || "1", 10);
    const requestedLimit = Number.parseInt(searchParams.get("limit") || "20", 10);
    const page = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1;
    const limit = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 20;
    if ((shopId && !UUID_PATTERN.test(shopId)) || (productId && !UUID_PATTERN.test(productId))) {
      return NextResponse.json({ error: "Invalid review target" }, { status: 400 });
    }

    const where = { ...(shopId ? { shopId } : {}), ...(productId ? { OR: [{ productId }, { items: { some: { productId } } }] } : {}) };
    const [reviews, total, aggregate] = await Promise.all([
      prisma.review.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          customer: { select: { id: true, firstName: true, lastName: true, avatarUrl: true } },
          // The shop needs to know which product was rated so it can look it up
          // and restock it if needed.
          product: { select: { id: true, name: true } },
          items: { select: { productId: true, rating: true, product: { select: { name: true } } } },
          order: { select: { items: { select: { productId: true } } } },
        },
      }),
      prisma.review.count({ where }),
      shopId
        ? prisma.review.aggregate({ where: { shopId }, _sum: { rating: true }, _count: { _all: true } })
        : Promise.resolve(null),
    ]);

    return NextResponse.json({
      reviews: reviews.map((review) => {
        const forItem = productId ? review.items.find((item) => item.productId === productId) : undefined;
        // Words about an order with several items may be about another item, so
        // an item's page leaves them out; the shop's page has them.
        const aboutItem = !forItem || new Set(review.order.items.map((item) => item.productId)).size === 1;
        return {
          id: review.id,
          customerId: review.customerId,
          customerName: `${review.customer.firstName} ${review.customer.lastName}`.trim() || "Customer",
          customerAvatar: review.customer.avatarUrl || undefined,
          shopId: review.shopId,
          productId: review.productId,
          productName: review.product?.name ?? undefined,
          orderId: review.orderId,
          // On an item's page, the item's own stars; everywhere else, the shop's.
          rating: forItem?.rating ?? review.rating,
          comment: aboutItem ? review.comment : null,
          items: productId ? [] : review.items.map((item) => ({ productId: item.productId, name: item.product.name, rating: item.rating })),
          createdAt: review.createdAt,
        };
      }),
      total,
      avgRating: aggregate ? averageRating(Number(aggregate._sum.rating ?? 0), aggregate._count._all) : 0,
      page,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    console.error("Reviews GET error:", error);
    return NextResponse.json({ error: "Failed to fetch reviews" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    if (session.role !== "customer") return NextResponse.json({ error: "Only customers can review orders" }, { status: 403 });

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    const { orderId, items, rating, comment, tags } = body as Record<string, unknown>;
    if (typeof orderId !== "string" || !UUID_PATTERN.test(orderId) || !isStars(rating)) {
      return NextResponse.json({ error: "A valid orderId and a rating from 1 to 5 are required" }, { status: 400 });
    }
    // "What went well?" or "What went wrong?"; keys that don't go with the stars are dropped.
    const allowed = new Set(reviewTagsFor(rating).map((t) => t.key));
    const tagList = Array.isArray(tags) ? [...new Set(tags.filter((t): t is string => typeof t === "string" && allowed.has(t)))] : [];
    const itemStars = readItems(items);
    if (!itemStars) return NextResponse.json({ error: "Each item needs a rating from 1 to 5" }, { status: 400 });
    if (comment !== undefined && (typeof comment !== "string" || comment.length > 1000)) {
      return NextResponse.json({ error: "Review comments must be 1,000 characters or fewer" }, { status: 400 });
    }

    const outcome = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id: orderId, customerId: session.id },
        select: { id: true, shopId: true, status: true, items: { select: { productId: true, productName: true } } },
      });
      if (!order) return { error: "Order not found", status: 404 as const };
      if (order.status !== "Completed") return { error: "You can review an order once it is completed", status: 400 as const };
      if (itemStars.some((stars) => !order.items.some((item) => item.productId === stars.productId))) {
        return { error: "That product was not part of this order", status: 400 as const };
      }

      const existing = await tx.review.findUnique({ where: { orderId } });
      if (existing) return { review: existing, duplicate: true as const };

      const review = await tx.review.create({
        data: {
          customerId: session.id,
          shopId: order.shopId,
          orderId,
          rating,
          comment: typeof comment === "string" && comment.trim() ? comment.trim() : null,
          tags: tagList,
          items: { create: itemStars },
        },
      });
      const shopAggregate = await tx.review.aggregate({ where: { shopId: order.shopId }, _sum: { rating: true }, _count: { _all: true } });
      await tx.shop.update({
        where: { id: order.shopId },
        data: {
          totalReviews: shopAggregate._count._all,
          rating: averageRating(shopAggregate._sum.rating ?? 0, shopAggregate._count._all),
          ratingScore: ratingScore(shopAggregate._sum.rating ?? 0, shopAggregate._count._all),
        },
      });

      // The order's stars are the shop's. An item only gets the ones given to it.
      await refreshProductRatings(tx, itemStars.map((stars) => stars.productId));
      const lowItems = itemStars
        .filter((stars) => isLowRating(stars.rating))
        .map((stars) => `${order.items.find((item) => item.productId === stars.productId)!.productName.slice(0, 40)} ${stars.rating}/5`);
      return { review, shopId: order.shopId, lowItems };
    });

    if ("error" in outcome) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    if ("duplicate" in outcome) {
      return NextResponse.json({ review: { id: outcome.review.id, rating: outcome.review.rating, comment: outcome.review.comment || "", createdAt: outcome.review.createdAt } });
    }

    const shop = await prisma.shop.findUnique({ where: { id: outcome.shopId }, select: { ownerId: true } });
    if (shop) {
      await createNotification({
        userId: shop.ownerId,
        type: "review",
        title: "New review on your shop",
        // A shop with 5 stars still hears about the item that got 1.
        message: `${rating}/5 stars${tagList.length ? ` · ${reviewTagLabels(tagList).join(", ").toLowerCase()}` : ""}${outcome.lowItems.length ? ` · ${outcome.lowItems.slice(0, 2).join(", ")}` : ""}${typeof comment === "string" && comment.trim() ? `: "${comment.trim().slice(0, 60)}"` : ""}`,
        actionUrl: `/shop/orders/${orderId}`,
      });
      // Tell the shop owner's order page and shop home to refresh so the
      // rating and review show up without a manual reload.
      try {
        await broadcastToUser(shop.ownerId, "review_submitted", {
          orderId,
          shopId: outcome.shopId,
          rating,
          comment: typeof comment === "string" ? comment.trim() : null,
          tags: tagList,
        });
      } catch (e) {
        console.error("Review realtime broadcast failed:", e);
      }
    }
    invalidateCache("shops:");
    invalidateCache("products:");
    return NextResponse.json({
      review: {
        id: outcome.review.id,
        rating: outcome.review.rating,
        comment: outcome.review.comment || "",
        createdAt: outcome.review.createdAt,
      },
    }, { status: 201 });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      return NextResponse.json({ error: "This order has already been reviewed" }, { status: 409 });
    }
    console.error("Reviews POST error:", error);
    return NextResponse.json({ error: "Failed to submit review" }, { status: 500 });
  }
}

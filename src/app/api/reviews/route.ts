import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { invalidateCache } from "@/lib/cache";
import { createNotification } from "@/lib/notifications";
import { averageRating, ratingScore } from "@/lib/rating";
import { reviewTagLabels, reviewTagsFor } from "@/lib/reviewTags";
import { broadcastToUser } from "@/lib/realtime/server";
import { userTopic } from "@/lib/realtime/topics";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

    const where = { ...(shopId ? { shopId } : {}), ...(productId ? { productId } : {}) };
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
        },
      }),
      prisma.review.count({ where }),
      shopId
        ? prisma.review.aggregate({ where: { shopId }, _sum: { rating: true }, _count: { _all: true } })
        : Promise.resolve(null),
    ]);

    return NextResponse.json({
      reviews: reviews.map((review) => ({
        id: review.id,
        customerId: review.customerId,
        customerName: `${review.customer.firstName} ${review.customer.lastName}`.trim() || "Customer",
        customerAvatar: review.customer.avatarUrl || undefined,
        shopId: review.shopId,
        productId: review.productId,
        productName: review.product?.name ?? undefined,
        orderId: review.orderId,
        rating: review.rating,
        comment: review.comment,
        createdAt: review.createdAt,
      })),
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
    const { orderId, productId, rating, comment, tags } = body as Record<string, unknown>;
    if (typeof orderId !== "string" || !UUID_PATTERN.test(orderId) || typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      return NextResponse.json({ error: "A valid orderId and a rating from 1 to 5 are required" }, { status: 400 });
    }
    // "What went well?" or "What went wrong?"; keys that don't go with the stars are dropped.
    const allowed = new Set(reviewTagsFor(rating).map((t) => t.key));
    const tagList = Array.isArray(tags) ? [...new Set(tags.filter((t): t is string => typeof t === "string" && allowed.has(t)))] : [];
    if (productId !== undefined && (typeof productId !== "string" || !UUID_PATTERN.test(productId))) {
      return NextResponse.json({ error: "Invalid product" }, { status: 400 });
    }
    if (comment !== undefined && (typeof comment !== "string" || comment.length > 1000)) {
      return NextResponse.json({ error: "Review comments must be 1,000 characters or fewer" }, { status: 400 });
    }

    const outcome = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id: orderId, customerId: session.id },
        select: { id: true, shopId: true, status: true, items: { select: { productId: true } } },
      });
      if (!order) return { error: "Order not found", status: 404 as const };
      if (order.status !== "Completed") return { error: "You can review an order once it is completed", status: 400 as const };
      if (typeof productId === "string" && !order.items.some((item) => item.productId === productId)) {
        return { error: "That product was not part of this order", status: 400 as const };
      }

      const existing = await tx.review.findUnique({ where: { orderId } });
      if (existing) return { review: existing, duplicate: true as const };

      const review = await tx.review.create({
        data: {
          customerId: session.id,
          shopId: order.shopId,
          productId: typeof productId === "string" ? productId : null,
          orderId,
          rating,
          comment: typeof comment === "string" && comment.trim() ? comment.trim() : null,
          tags: tagList,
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

      // A review belongs to the order; the product only gets the stars when the
      // order was for that one product, otherwise the star count would be
      // attributed to a product the customer never singled out.
      if (typeof productId === "string") {
        const productAggregate = await tx.review.aggregate({ where: { productId }, _sum: { rating: true }, _count: { _all: true } });
        await tx.product.update({
          where: { id: productId },
          data: {
            rating: averageRating(productAggregate._sum.rating ?? 0, productAggregate._count._all),
            ratingScore: ratingScore(productAggregate._sum.rating ?? 0, productAggregate._count._all),
            reviews: productAggregate._count._all,
          },
        });
      }
      return { review, shopId: order.shopId };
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
        message: `${rating}/5 stars${tagList.length ? ` · ${reviewTagLabels(tagList).join(", ").toLowerCase()}` : ""}${typeof comment === "string" && comment.trim() ? `: "${comment.trim().slice(0, 60)}"` : ""}`,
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

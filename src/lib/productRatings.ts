import type { Prisma } from "@prisma/client";
import { averageRating, ratingScore } from "@/lib/rating";

/**
 * Works out these products' stars again after a review. An item's stars come
 * from two places: the ones buyers gave it (`review_items`), and reviews from
 * before items had their own stars, where the order's one rating counts for it.
 */
export async function refreshProductRatings(tx: Prisma.TransactionClient, productIds: string[]) {
  if (!productIds.length) return;
  const own = await tx.reviewItem.groupBy({ by: ["productId"], where: { productId: { in: productIds } }, _sum: { rating: true }, _count: { _all: true } });
  const older = await tx.review.groupBy({ by: ["productId"], where: { productId: { in: productIds } }, _sum: { rating: true }, _count: { _all: true } });
  // Always in the same order, so two reviews sharing items can't block each other.
  for (const id of [...new Set(productIds)].sort()) {
    const rows = [own.find((r) => r.productId === id), older.find((r) => r.productId === id)];
    const total = rows.reduce((sum, r) => sum + (r?._sum.rating ?? 0), 0);
    const count = rows.reduce((sum, r) => sum + (r?._count._all ?? 0), 0);
    await tx.product.update({ where: { id }, data: { rating: averageRating(total, count), ratingScore: ratingScore(total, count), reviews: count } });
  }
}

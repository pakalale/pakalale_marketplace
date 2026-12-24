import { invalidateCache } from "@/lib/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ownShop } from "@/lib/shopHome";
import { emitFeedUpdated } from "@/lib/feedRealtime";

export interface ShopPromotionRow {
  id: string;
  postId: string | null;
  productId: string;
  productName: string | null;
  productSlug: string | null;
  productPhoto: string | null;
  promoPrice: number;
  normalPrice: number;
  startsAt: string;
  endsAt: string;
  stoppedAt: string | null;
  status: "scheduled" | "active" | "ended" | "stopped";
}

/** All promotions for the shop, newest first. */
export async function shopPromotionList(ownerId: string): Promise<{ shop: { id: string; name: string }; promotions: ShopPromotionRow[] } | null> {
  const shop = await ownShop(ownerId);
  if (!shop) return null;
  const rows = await prisma.promotion.findMany({
    where: { shopId: shop.id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      postId: true,
      productId: true,
      promoPrice: true,
      normalPrice: true,
      startsAt: true,
      endsAt: true,
      stoppedAt: true,
      product: { select: { name: true, slug: true, imagesUrl: true } },
    },
  });
  const now = Date.now();
  const promotions: ShopPromotionRow[] = rows.map((r) => {
    let status: "scheduled" | "active" | "ended" | "stopped" = "active";
    if (r.stoppedAt) status = "stopped";
    else if (r.endsAt.getTime() <= now) status = "ended";
    else if (r.startsAt.getTime() > now) status = "scheduled";
    return {
      id: r.id,
      postId: r.postId,
      productId: r.productId,
      productName: r.product?.name ?? null,
      productSlug: r.product?.slug ?? null,
      productPhoto: r.product?.imagesUrl?.[0] ?? null,
      promoPrice: Number(r.promoPrice),
      normalPrice: Number(r.normalPrice),
      startsAt: r.startsAt.toISOString(),
      endsAt: r.endsAt.toISOString(),
      stoppedAt: r.stoppedAt ? r.stoppedAt.toISOString() : null,
      status,
    };
  });
  return { shop: { id: shop.id, name: shop.name }, promotions };
}

/** Stops one of the shop's promotions early; null when it isn't theirs. */
export async function stopPromotion(ownerId: string, promotionId: string) {
  const shop = await ownShop(ownerId);
  if (!shop) return null;
  const promo = await prisma.promotion.findFirst({ where: { id: promotionId, shopId: shop.id } });
  if (!promo) return null;
  if (promo.stoppedAt) return { alreadyStopped: true as const };
  const { count } = await prisma.promotion.updateMany({ where: { id: promotionId, stoppedAt: null }, data: { stoppedAt: new Date() } });
  if (count) {
    invalidateCache("discover:");
    invalidateCache("feed:");
  }
  // Also stop the feed post's promotion flag if any.
  if (promo.postId) {
    await prisma.feedPost.update({ where: { id: promo.postId }, data: { isPromotion: false } }).catch(() => {});
    try { await emitFeedUpdated({ type: "post_updated", postId: promo.postId }); } catch {}
  }
  return { stopped: true as const };
}

/** Extends one of the shop's promotions by the given number of days. */
export async function extendPromotion(ownerId: string, promotionId: string, days: number) {
  const shop = await ownShop(ownerId);
  if (!shop) return null;
  const promo = await prisma.promotion.findFirst({ where: { id: promotionId, shopId: shop.id } });
  if (!promo || promo.stoppedAt) return null;
  const base = Math.max(promo.endsAt.getTime(), Date.now());
  const newEnds = new Date(base + days * 86_400_000);
  await prisma.promotion.update({ where: { id: promotionId }, data: { endsAt: newEnds } });
  if (promo.postId) {
    const post = await prisma.feedPost.findUnique({ where: { id: promo.postId }, select: { productSnapshot: true } });
    const snapshot = post?.productSnapshot;
    if (snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)) {
      const record = { ...(snapshot as Record<string, unknown>), endsAt: newEnds.toISOString() };
      await prisma.feedPost.update({ where: { id: promo.postId }, data: { productSnapshot: record as Prisma.InputJsonValue } }).catch(() => {});
    }
    try { await emitFeedUpdated({ type: "post_updated", postId: promo.postId }); } catch {}
  }
  invalidateCache("discover:");
  invalidateCache("feed:");
  return { extended: true as const, endsAt: newEnds.toISOString() };
}
import { Prisma } from "@prisma/client";
import { activePromotions, LIVE_SHOP, PRODUCT_CARD_SELECT, toDiscoverProduct, withPhotoDetails, type DiscoverProduct } from "@/lib/discover";
import { formatMoney } from "@/lib/format";
import { createNotification } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { productHref } from "@/lib/productLink";

/**
 * Saved products on the server (Phase 4b, B12). The heart still answers
 * instantly from the browser; signed-in buyers' hearts are also kept here so
 * they follow the account and so we can tell them when the price drops or the
 * item is back in stock.
 */

const MAX_SAVED = 500;
// One alert per saved product a day at most, however often the shop edits it.
const ALERT_GAP_MS = 24 * 60 * 60 * 1000;

export async function loadSavedProducts(userId: string): Promise<DiscoverProduct[]> {
  const rows = await prisma.savedProduct.findMany({
    where: { userId, product: { shop: LIVE_SHOP } },
    orderBy: { createdAt: "desc" },
    take: MAX_SAVED,
    select: { product: { select: PRODUCT_CARD_SELECT } },
  });
  const promos = await activePromotions(rows.map((r) => r.product.id));
  return withPhotoDetails(rows.map((r) => toDiscoverProduct(r.product, promos.get(r.product.id))));
}

/** Save these products (idempotent), keeping the price each was saved at. */
export async function saveProducts(userId: string, productIds: string[]) {
  const ids = [...new Set(productIds)].slice(0, MAX_SAVED);
  if (!ids.length) return 0;
  const products = await prisma.product.findMany({ where: { id: { in: ids } }, select: { id: true, price: true } });
  const promos = await activePromotions(products.map((p) => p.id));
  const created = await prisma.savedProduct.createMany({
    data: products.map((p) => ({ userId, productId: p.id, savedPrice: promos.get(p.id)?.promoPrice ?? p.price })),
    skipDuplicates: true,
  });
  return created.count;
}

export async function unsaveProduct(userId: string, productId: string) {
  await prisma.savedProduct.deleteMany({ where: { userId, productId } });
}

type Shelf = { price: Prisma.Decimal | number; stock: number; isAvailable: boolean };

/**
 * After a shop edits a product: tell the people who saved it when it now costs
 * less than when they saved it, or when it was sold out and is back.
 */
export async function alertSavers(product: { id: string; slug: string | null; name: string }, before: Shelf, after: Shelf) {
  try {
    const wasOut = !before.isAvailable || before.stock <= 0;
    const isIn = after.isAvailable && after.stock > 0;
    const backInStock = wasOut && isIn;
    const newPrice = Number(after.price);
    const cheaper = newPrice < Number(before.price) && isIn;
    if (!backInStock && !cheaper) return;

    const cutoff = new Date(Date.now() - ALERT_GAP_MS);
    const savers = await prisma.savedProduct.findMany({
      where: {
        productId: product.id,
        OR: [{ lastNotifiedAt: null }, { lastNotifiedAt: { lt: cutoff } }],
        ...(backInStock ? {} : { savedPrice: { gt: newPrice } }),
      },
      select: { id: true, userId: true, savedPrice: true },
      take: 1000,
    });
    if (!savers.length) return;
    const href = productHref(product);
    await prisma.savedProduct.updateMany({ where: { id: { in: savers.map((s) => s.id) } }, data: { lastNotifiedAt: new Date() } });
    await Promise.all(
      savers.map((s) => {
        const was = Number(s.savedPrice);
        const dropped = newPrice < was;
        return createNotification({
          userId: s.userId,
          type: "saved",
          title: backInStock && !dropped ? "Back in stock" : "Price drop on something you saved",
          message: dropped
            ? `${product.name} is now ${formatMoney(newPrice)}. It was ${formatMoney(was)}.`
            : `${product.name} is back in stock at ${formatMoney(newPrice)}.`,
          actionUrl: href,
          relatedId: product.id,
          pushKind: dropped ? "PriceDrops" : "BackInStock",
        });
      })
    );
  } catch (error) {
    console.error("Saved product alerts failed:", error);
  }
}

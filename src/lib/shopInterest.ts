import { ShopInterestStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createNotification } from "@/lib/notifications";

/**
 * Notify customers who opted in ("Notify Me When Available") that a shop
 * is available again after a verified subscription renewal.
 * Each request is notified at most once (notifiedAt is set).
 */
export async function notifyShopInterestCustomers(shopId: string) {
  const interests = await prisma.shopInterest.findMany({
    where: { shopId, status: ShopInterestStatus.Active },
  });
  const shop = await prisma.shop.findUnique({ where: { id: shopId }, select: { name: true, ownerId: true, location: { select: { slug: true } } } });
  if (!shop) return;
  // Every shop has a public storefront now, with or without a market.
  const shopUrl = `/s/${shopId}`;
  for (const interest of interests) {
    if (interest.notifiedAt) continue;
    const product = interest.productId
      ? await prisma.product.findUnique({ where: { id: interest.productId }, select: { name: true } })
      : null;
    await createNotification({
      userId: interest.customerId,
      type: "system",
      title: "Shop is available again",
      message: interest.productId && product
        ? `The product "${product.name}" is available again on ${shop.name}.`
        : `The shop ${shop.name} is available again.`,
      actionUrl: shopUrl,
      relatedId: interest.id,
    });
  }
  await prisma.shopInterest.updateMany({
    where: { shopId, status: ShopInterestStatus.Active },
    data: { notifiedAt: new Date() },
  });
}

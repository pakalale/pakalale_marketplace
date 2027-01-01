import { randomInt, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import type { Prisma } from "@prisma/client";
import { shortOrderId } from "@/lib/format";
import { clearOrderSteps, createNotification } from "@/lib/notifications";
import { emitOrderStatusChanged } from "@/lib/orderRealtime";
import { prisma } from "@/lib/prisma";

/**
 * The pickup order's steps that several routes share (Phase 3b): putting stock
 * back, the 4-digit pickup code, and the 1-hour reply limit (correction 1).
 */

/** Wrong codes allowed before the handover is locked, so a code can't be guessed. */
export const PICKUP_CODE_TRIES = 5;

/** A 4-digit code the buyer shows at the shop. Leading zeros are fine ("0427"). */
export function newPickupCode(): string {
  return String(randomInt(0, 10_000)).padStart(4, "0");
}

/** Hash a pickup code with bcrypt so the database never holds plain text. */
export async function hashPickupCode(code: string): Promise<string> {
  return bcrypt.hash(code, 10);
}

/** Check a plain pickup code against a stored bcrypt hash. */
export async function verifyPickupCode(code: string, hash: string): Promise<boolean> {
  if (/^\d{4}$/.test(hash)) {
    return /^\d{4}$/.test(code) && timingSafeEqual(Buffer.from(code), Buffer.from(hash));
  }
  return bcrypt.compare(code, hash);
}

type Tx = Prisma.TransactionClient;

/**
 * Put an order's items back in stock, once (inventoryRestockedAt guards it),
 * including the chosen size or colour.
 */
export async function restockOrder(tx: Tx, order: { id: string; items: { productId: string; variantId: string | null; quantity: number }[] }, now = new Date()) {
  const first = await tx.order.updateMany({ where: { id: order.id, inventoryRestockedAt: null }, data: { inventoryRestockedAt: now } });
  if (first.count !== 1) return;
  for (const item of order.items) {
    // isAvailable is the shop's own "show in my shop" switch, so a cancelled
    // order must not un-hide a product the shop hid.
    await tx.product.update({ where: { id: item.productId }, data: { stock: { increment: item.quantity } } });
    if (item.variantId) await tx.productVariant.updateMany({ where: { id: item.variantId }, data: { stock: { increment: item.quantity } } });
  }
}

export const NO_REPLY_REASON = "The shop didn't confirm in time";

/**
 * Orders the shop didn't confirm by `confirmBy` cancel themselves. Vercel
 * Cron only runs on production, so this runs whenever orders are read (the
 * buyer's list, the shop's list): the moment anyone looks, the order is
 * already in its right state. `where` narrows it to the orders being read.
 */
export async function expireUnconfirmed(where: Prisma.OrderWhereInput = {}, now = new Date()): Promise<number> {
  const due = await prisma.order.findMany({
    where: { ...where, status: "OrderPlaced", confirmBy: { lt: now } },
    select: { id: true, customerId: true, shop: { select: { name: true, ownerId: true } }, items: { select: { productId: true, variantId: true, quantity: true } } },
    take: 50,
  });
  let cancelled = 0;
  for (const order of due) {
    const done = await prisma.$transaction(async (tx) => {
      // Only if it is still waiting: the shop may have confirmed a moment ago.
      const moved = await tx.order.updateMany({
        where: { id: order.id, status: "OrderPlaced" },
        data: { status: "Cancelled", cancelledAt: now, cancelledBy: "System", cancellationReason: NO_REPLY_REASON },
      });
      if (moved.count !== 1) return false;
      await restockOrder(tx, order, now);
      return true;
    });
    if (!done) continue;
    cancelled += 1;
    const ref = shortOrderId(order.id);
    emitOrderStatusChanged({ orderId: order.id, customerId: order.customerId, shopOwnerId: order.shop.ownerId, status: "cancelled", previousStatus: "order_placed", deliveryMethod: "pickup", cancellationReason: NO_REPLY_REASON });
    await clearOrderSteps(order.id, [order.customerId, order.shop.ownerId]);
    await Promise.all([
      createNotification({
        userId: order.customerId,
        type: "order",
        title: `Order cancelled ${ref}`,
        message: `${order.shop.name} didn't confirm your order in time, so we cancelled it. You have nothing to pay. You can order from another shop.`,
        actionUrl: `/customer/orders/${order.id}`,
        relatedId: order.id,
      }),
      createNotification({
        userId: order.shop.ownerId,
        type: "order",
        title: `Order cancelled ${ref}`,
        message: "This order cancelled itself because it wasn't confirmed in time. Confirm new orders sooner so buyers don't miss out.",
        actionUrl: `/shop/orders/${order.id}`,
        relatedId: order.id,
      }),
    ]).catch((error) => console.error("No-reply notifications failed:", error));
  }
  return cancelled;
}

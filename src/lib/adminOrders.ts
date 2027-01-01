import type { OrderStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { shortOrderId } from "@/lib/format";
import { clearOrderSteps, createNotification } from "@/lib/notifications";
import { emitOrderStatusChanged } from "@/lib/orderRealtime";
import { expireUnconfirmed, restockOrder } from "@/lib/orderFlow";
import { CONFIRM_WITHIN_MS } from "@/lib/replyLimit";
import { lusakaMidnight } from "@/lib/shopHome";

/**
 * Orders across every shop, for the admin Orders page and the dashboard.
 * Correction 1: a shop has 1 hour to confirm; the team's queue is orders with
 * no reply after 30 minutes, so they can call the shop before it cancels.
 * Correction 2: the selected filter shows exactly the rows its count says.
 */

export const NO_REPLY_MINUTES = 30;

/** When the shop's hour started: at the order, or when it opened if it was closed. */
export function waitingSince(order: { createdAt: Date; confirmBy: Date | null }): Date {
  return order.confirmBy ? new Date(order.confirmBy.getTime() - CONFIRM_WITHIN_MS) : order.createdAt;
}

/** Orders whose shop has been open and silent for 30 minutes. */
export function noReplyWhere(now: Date): Prisma.OrderWhereInput {
  const since = new Date(now.getTime() - NO_REPLY_MINUTES * 60_000);
  return {
    status: "OrderPlaced",
    OR: [{ confirmBy: { lte: new Date(since.getTime() + CONFIRM_WITHIN_MS) } }, { confirmBy: null, createdAt: { lte: since } }],
  };
}

export type AdminOrderFilter = "all" | "no_reply" | "waiting" | "ready" | "collected" | "cancelled" | "disputes";

const OPEN: OrderStatus[] = ["OrderPlaced", "Approved", "ReadyForPickup", "EnRoute", "Arrived", "AgentAssigned", "DeliveryInProgress"];
const DONE: OrderStatus[] = ["Completed", "Delivered"];

function whereFor(filter: AdminOrderFilter, now: Date): Prisma.OrderWhereInput {
  switch (filter) {
    case "no_reply":
      return noReplyWhere(now);
    case "waiting":
      return { status: { in: ["OrderPlaced", "Approved"] } };
    case "ready":
      return { status: "ReadyForPickup" };
    case "collected":
      return { status: { in: DONE } };
    case "cancelled":
      return { status: "Cancelled" };
    case "disputes":
      return { reports: { some: { kind: "Dispute", status: "Open" } } };
    default:
      return {};
  }
}

async function searchWhere(q: string): Promise<Prisma.OrderWhereInput> {
  const term = q.trim().replace(/^#/, "");
  if (!term) return {};
  // "#E52A21" is the end of the order's id (shortOrderId); ids are uuid, so match them as text.
  const byRef = /^[0-9a-f]{3,6}$/i.test(term)
    ? (await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM orders WHERE right(replace(id::text, '-', ''), 6) ILIKE ${term.toLowerCase().slice(0, 6) + "%"} LIMIT 50`).map((r) => r.id)
    : [];
  return {
    OR: [
      ...(byRef.length ? [{ id: { in: byRef } }] : []),
      { customerName: { contains: term, mode: "insensitive" } },
      { customer: { OR: [{ firstName: { contains: term, mode: "insensitive" } }, { lastName: { contains: term, mode: "insensitive" } }, { email: { contains: term, mode: "insensitive" } }] } },
      { shop: { name: { contains: term, mode: "insensitive" } } },
    ],
  };
}

export interface AdminOrderRow {
  id: string;
  ref: string;
  buyer: string;
  shop: { id: string; name: string; hasPhone: boolean };
  total: number;
  status: "no_reply" | "waiting" | "confirmed" | "ready" | "collected" | "cancelled";
  waitingMinutes: number | null;
  dispute: boolean;
  createdAt: string;
}

function rowStatus(status: OrderStatus, waiting: number): AdminOrderRow["status"] {
  if (status === "OrderPlaced") return waiting >= NO_REPLY_MINUTES ? "no_reply" : "waiting";
  if (status === "ReadyForPickup") return "ready";
  if (DONE.includes(status)) return "collected";
  if (status === "Cancelled") return "cancelled";
  return "confirmed";
}

export async function adminOrders(opts: { filter: AdminOrderFilter; q: string; page: number; limit?: number }) {
  // Settle orders past the hour first, so nothing shows as waiting that already cancelled.
  await expireUnconfirmed();
  const now = new Date();
  const limit = opts.limit ?? 30;
  const search = await searchWhere(opts.q);
  const where: Prisma.OrderWhereInput = { AND: [whereFor(opts.filter, now), search] };
  const filters: AdminOrderFilter[] = ["all", "no_reply", "waiting", "ready", "collected", "cancelled", "disputes"];
  const today = lusakaMidnight(now);

  const [rows, total, counts, todayAgg] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (opts.page - 1) * limit,
      take: limit,
      select: {
        id: true,
        status: true,
        total: true,
        createdAt: true,
        confirmBy: true,
        customerName: true,
        customer: { select: { firstName: true, lastName: true } },
        shop: { select: { id: true, name: true, contactPhone: true } },
        reports: { where: { kind: "Dispute", status: "Open" }, select: { id: true }, take: 1 },
      },
    }),
    prisma.order.count({ where }),
    Promise.all(filters.map((f) => prisma.order.count({ where: { AND: [whereFor(f, now), search] } }))),
    prisma.order.aggregate({ where: { createdAt: { gte: today }, status: { not: "Cancelled" } }, _count: { _all: true }, _sum: { total: true } }),
  ]);

  return {
    orders: rows.map<AdminOrderRow>((o) => {
      const waiting = Math.max(0, Math.floor((now.getTime() - waitingSince(o).getTime()) / 60_000));
      return {
        id: o.id,
        ref: shortOrderId(o.id),
        buyer: o.customerName || `${o.customer.firstName} ${o.customer.lastName}`.trim() || "Buyer",
        shop: { id: o.shop.id, name: o.shop.name, hasPhone: Boolean(o.shop.contactPhone) },
        total: Number(o.total),
        status: rowStatus(o.status, waiting),
        waitingMinutes: o.status === "OrderPlaced" ? waiting : null,
        dispute: o.reports.length > 0,
        createdAt: o.createdAt.toISOString(),
      };
    }),
    total,
    page: opts.page,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    counts: Object.fromEntries(filters.map((f, i) => [f, counts[i]])) as Record<AdminOrderFilter, number>,
    today: { count: todayAgg._count._all, value: Number(todayAgg._sum.total ?? 0) },
  };
}

export class AdminOrderError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

/** Cancel on the shop's behalf (it can't be reached) and tell both sides. */
export async function adminCancelOrder(orderId: string, reason: string) {
  const now = new Date();
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true, status: true, customerId: true, shop: { select: { name: true, ownerId: true } }, items: { select: { productId: true, variantId: true, quantity: true } } },
  });
  if (!order) throw new AdminOrderError("Order not found", 404);
  if (!OPEN.includes(order.status)) throw new AdminOrderError("This order is already finished");
  const text = reason.trim().slice(0, 300) || "Cancelled by the Pakalale team";
  const done = await prisma.$transaction(async (tx) => {
    const moved = await tx.order.updateMany({
      where: { id: order.id, status: order.status },
      data: { status: "Cancelled", cancelledAt: now, cancelledBy: "Admin", cancellationReason: text },
    });
    if (moved.count !== 1) return false;
    await restockOrder(tx, order, now);
    return true;
  });
  if (!done) throw new AdminOrderError("The order changed just now. Look again.", 409);
  const ref = shortOrderId(order.id);
  emitOrderStatusChanged({ orderId: order.id, customerId: order.customerId, shopOwnerId: order.shop.ownerId, status: "cancelled", previousStatus: order.status === "OrderPlaced" ? "order_placed" : "approved", deliveryMethod: "pickup", cancellationReason: text });
  await clearOrderSteps(order.id, [order.customerId, order.shop.ownerId]);
  await Promise.allSettled([
    createNotification({
      userId: order.customerId,
      type: "order",
      title: `Order cancelled ${ref}`,
      message: `The Pakalale team cancelled your order at ${order.shop.name}: ${text}. You have nothing to pay.`,
      actionUrl: `/customer/orders/${order.id}`,
      relatedId: order.id,
    }),
    createNotification({
      userId: order.shop.ownerId,
      type: "order",
      title: `Order cancelled ${ref}`,
      message: `The Pakalale team cancelled this order: ${text}.`,
      actionUrl: `/shop/orders/${order.id}`,
      relatedId: order.id,
    }),
  ]);
  return { ref, shop: order.shop.name };
}

/** The shop's number for Call shop; the caller logs that it was shown. */
export async function shopPhoneForOrder(orderId: string) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { id: true, shop: { select: { id: true, name: true, contactPhone: true } } } });
  if (!order) throw new AdminOrderError("Order not found", 404);
  if (!order.shop.contactPhone) throw new AdminOrderError("This shop has no phone number");
  return { phone: order.shop.contactPhone, shop: order.shop };
}

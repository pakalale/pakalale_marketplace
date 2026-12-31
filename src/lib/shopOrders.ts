import type { Prisma } from "@prisma/client";
import { emitChatMessage } from "@/lib/chatRealtime";
import { findPairChat, invalidateChatCaches, linkChat } from "@/lib/chatThreads";
import { variantText } from "@/lib/checkout";
import { PICKUP_CODE_TRIES, expireUnconfirmed } from "@/lib/orderFlow";
import { prisma } from "@/lib/prisma";
import { ownShop } from "@/lib/shopHome";
import { countsStock } from "@/lib/stockCount";

/**
 * A shop's orders as its Orders pages show them (Phase 5c). Changing an
 * order's step stays with PUT /api/orders, which already confirms, sets the
 * pickup code, checks it at handover, cancels and tells everyone.
 */

const PAYMENT = { Cash: "cash", AirtelMoney: "airtel_money", MtnMomo: "mtn_momo", ZamtelKwacha: "zamtel_kwacha", MobileMoney: "mobile_money" } as const;
export type PaymentKey = (typeof PAYMENT)[keyof typeof PAYMENT];

const STATUS = {
  OrderPlaced: "order_placed",
  Approved: "approved",
  ReadyForPickup: "ready_for_pickup",
  EnRoute: "en_route",
  Arrived: "arrived",
  AgentAssigned: "agent_assigned",
  DeliveryInProgress: "delivery_in_progress",
  Delivered: "delivered",
  Completed: "completed",
  Cancelled: "cancelled",
} as const;
export type ShopOrderStatus = (typeof STATUS)[keyof typeof STATUS];

export interface ShopOrderItem {
  productId: string;
  name: string;
  photo: string | null;
  variantText: string | null;
  quantity: number;
  unitPrice: number;
  pickupNote: string | null;
}

export interface ShopOrder {
  id: string;
  status: ShopOrderStatus;
  method: "pickup" | "delivery";
  createdAt: string;
  confirmBy: string | null;
  confirmedAt: string | null;
  readyAt: string | null;
  collectedAt: string | null;
  cancelledAt: string | null;
  cancelledBy: "buyer" | "shop" | "system" | "admin" | null;
  cancellationReason: string | null;
  /** YYYY-MM-DD. */
  collectBy: string | null;
  payment: PaymentKey;
  paidWith: PaymentKey | null;
  total: number;
  note: string | null;
  items: ShopOrderItem[];
  buyer: {
    id: string;
    name: string;
    firstName: string;
    avatar: string | null;
    /** The number the buyer gave for this order, only while it's open. */
    phone: string | null;
    joinedYear: number;
    ordersWithShop: number;
  };
  /** The shop's stars, and the ones each item got (the buyer may skip items). */
  review: { rating: number; comment: string; tags: string[]; items: { productId: string; rating: number }[] } | null;
  /** Wrong pickup codes left before handover locks. */
  codeTriesLeft: number;
  /** The order has a code to check at handover (older orders don't). */
  hasCode: boolean;
}

const SELECT = {
  id: true,
  status: true,
  deliveryMethod: true,
  createdAt: true,
  confirmBy: true,
  confirmedAt: true,
  readyAt: true,
  collectedAt: true,
  cancelledAt: true,
  cancelledBy: true,
  cancellationReason: true,
  collectBy: true,
  pickupCode: true,
  pickupCodeAttempts: true,
  paymentMethod: true,
  collectedPaymentMethod: true,
  total: true,
  notes: true,
  customerName: true,
  customerPhone: true,
  customerId: true,
  customer: { select: { firstName: true, lastName: true, avatarUrl: true, createdAt: true } },
  items: {
    select: {
      productId: true,
      productName: true,
      quantity: true,
      unitPrice: true,
      variantLabel: true,
      variant: { select: { options: true, label: true } },
      product: { select: { imagesUrl: true, pickupNote: true } },
    },
  },
  reviews: { select: { rating: true, comment: true, tags: true, items: { select: { productId: true, rating: true } } }, take: 1 },
} satisfies Prisma.OrderSelect;

type Row = Prisma.OrderGetPayload<{ select: typeof SELECT }>;

const OPEN: Row["status"][] = ["OrderPlaced", "Approved", "ReadyForPickup", "EnRoute", "Arrived", "AgentAssigned", "DeliveryInProgress", "Delivered"];

function toOrder(o: Row, ordersWithShop: number): ShopOrder {
  const name = o.customerName?.trim() || `${o.customer.firstName} ${o.customer.lastName}`.trim() || "Buyer";
  const open = OPEN.includes(o.status);
  return {
    id: o.id,
    status: STATUS[o.status],
    method: o.deliveryMethod === "Pickup" ? "pickup" : "delivery",
    createdAt: o.createdAt.toISOString(),
    confirmBy: o.confirmBy?.toISOString() ?? null,
    confirmedAt: o.confirmedAt?.toISOString() ?? null,
    readyAt: o.readyAt?.toISOString() ?? null,
    collectedAt: o.collectedAt?.toISOString() ?? null,
    cancelledAt: o.cancelledAt?.toISOString() ?? null,
    cancelledBy: o.cancelledBy ? (({ Buyer: "buyer", Shop: "shop", System: "system", Admin: "admin" }) as const)[o.cancelledBy] : null,
    cancellationReason: o.cancellationReason,
    collectBy: o.collectBy ? o.collectBy.toISOString().slice(0, 10) : null,
    payment: PAYMENT[o.paymentMethod],
    paidWith: o.collectedPaymentMethod ? PAYMENT[o.collectedPaymentMethod] : null,
    total: Number(o.total),
    note: o.notes,
    items: o.items.map((i) => ({
      productId: i.productId,
      name: i.productName,
      photo: i.product.imagesUrl[0] ?? null,
      variantText: i.variant ? variantText(Array.isArray(i.variant.options) ? (i.variant.options as { name: string; value: string }[]) : [], i.variant.label) : i.variantLabel,
      quantity: i.quantity,
      unitPrice: Number(i.unitPrice),
      pickupNote: i.product.pickupNote,
    })),
    buyer: {
      id: o.customerId,
      name,
      firstName: name.split(/\s+/)[0],
      avatar: o.customer.avatarUrl,
      // The shop calls about an open order; once it's closed the number stays private.
      phone: open ? o.customerPhone : null,
      joinedYear: o.customer.createdAt.getUTCFullYear(),
      ordersWithShop,
    },
    review: o.reviews[0] ? { rating: o.reviews[0].rating, comment: o.reviews[0].comment ?? "", tags: o.reviews[0].tags, items: o.reviews[0].items } : null,
    codeTriesLeft: Math.max(0, PICKUP_CODE_TRIES - o.pickupCodeAttempts),
    hasCode: Boolean(o.pickupCode),
  };
}

async function replyMinutes() {
  const config = await prisma.platformConfig.findFirst({ select: { orderReplyMinutes: true } });
  return config?.orderReplyMinutes ?? 60;
}

async function buyerCounts(shopId: string, customerIds: string[]) {
  if (!customerIds.length) return new Map<string, number>();
  const rows = await prisma.order.groupBy({ by: ["customerId"], where: { shopId, customerId: { in: customerIds } }, _count: { _all: true } });
  return new Map(rows.map((r) => [r.customerId, r._count._all]));
}

export async function shopOrderList(ownerId: string) {
  const shop = await ownShop(ownerId);
  if (!shop) return null;
  // The 1-hour reply limit, applied as the orders are read (B2).
  await expireUnconfirmed({ shopId: shop.id }).catch((error) => console.error("No-reply cancel failed:", error));
  const [rows, minutes] = await Promise.all([
    prisma.order.findMany({ where: { shopId: shop.id }, orderBy: { createdAt: "desc" }, take: 300, select: SELECT }),
    replyMinutes(),
  ]);
  const counts = await buyerCounts(shop.id, [...new Set(rows.map((r) => r.customerId))]);
  return { orders: rows.map((r) => toOrder(r, counts.get(r.customerId) ?? 1)), replyMinutes: minutes };
}

export async function shopOrderDetail(ownerId: string, orderId: string) {
  const shop = await ownShop(ownerId);
  if (!shop) return null;
  await expireUnconfirmed({ shopId: shop.id, id: orderId }).catch((error) => console.error("No-reply cancel failed:", error));
  const row = await prisma.order.findFirst({ where: { id: orderId, shopId: shop.id }, select: SELECT });
  if (!row) return null;
  const [counts, minutes] = await Promise.all([buyerCounts(shop.id, [row.customerId]), replyMinutes()]);
  return { order: toOrder(row, counts.get(row.customerId) ?? 1), replyMinutes: minutes };
}

export const MESSAGE_MAX = 500;

/**
 * After the shop declines: its own words to the buyer in their chat, and,
 * when it declined for being out of stock, the ordered items marked sold out
 * (cancelling put the reserved stock back on the shelf).
 */
export async function afterDecline(ownerId: string, orderId: string, input: { message: string | null; soldOut: boolean }) {
  const shop = await ownShop(ownerId);
  if (!shop) return { error: "Order not found.", status: 404 } as const;
  const order = await prisma.order.findFirst({
    where: { id: orderId, shopId: shop.id },
    select: {
      id: true,
      status: true,
      cancelledBy: true,
      customerId: true,
      items: { select: { productId: true, variantId: true, product: { select: { isService: true, trackStock: true } } } },
    },
  });
  if (!order) return { error: "Order not found.", status: 404 } as const;
  if (order.status !== "Cancelled" || order.cancelledBy !== "Shop") return { error: "Decline the order first.", status: 409 } as const;

  if (input.soldOut) {
    const counted = order.items.filter((i) => countsStock(i.product));
    await prisma.$transaction(async (tx) => {
      for (const item of counted) {
        if (item.variantId) {
          // One version sold out: the product's total drops by what that version had.
          const v = await tx.productVariant.findUnique({ where: { id: item.variantId }, select: { stock: true } });
          if (!v || v.stock <= 0) continue;
          await tx.productVariant.update({ where: { id: item.variantId }, data: { stock: 0 } });
          await tx.product.updateMany({ where: { id: item.productId, stock: { gte: v.stock } }, data: { stock: { decrement: v.stock } } });
        } else {
          await tx.product.update({ where: { id: item.productId }, data: { stock: 0 } });
        }
      }
    });
  }

  const text = input.message?.trim().slice(0, MESSAGE_MAX);
  if (text) {
    const owner = await prisma.user.findUnique({ where: { id: ownerId }, select: { firstName: true, lastName: true } });
    const senderName = owner ? `${owner.firstName} ${owner.lastName}`.trim() : shop.name;
    let chat = await findPairChat(order.customerId, ownerId);
    if (!chat) {
      const created = await prisma.chat.create({
        data: { type: "general", participants: { create: [{ userId: order.customerId }, { userId: ownerId }] } },
        select: { id: true },
      });
      chat = { ...created, orderId: null, productId: null, _count: { participants: 2 } };
    }
    const chatId = chat.id;
    // Pin the order first, so its "cancelled" line comes before the shop's words.
    await linkChat({ id: chatId }, { orderId: order.id }, { customerId: order.customerId, shopOwnerId: ownerId }).catch((error) => console.error("Decline chat link failed:", error));
    const m = await prisma.$transaction(async (tx) => {
      const created = await tx.message.create({ data: { chatId, senderId: ownerId, senderRole: "ShopOwner", senderName, content: text, type: "Text" } });
      await tx.chat.update({ where: { id: chatId }, data: { lastMessageId: created.id, lastMessageAt: created.createdAt } });
      return created;
    });
    invalidateChatCaches(chatId, [order.customerId, ownerId]);
    await emitChatMessage({ chatId, messageId: m.id, senderId: ownerId, senderName, content: m.content, type: "text", createdAt: m.createdAt.toISOString(), recipientIds: [order.customerId] });
  }
  return { ok: true as const };
}

import type { Prisma } from "@prisma/client";
import { countsStock } from "@/lib/stockCount";
import { shortOrderId } from "@/lib/format";
import { readShopWeek, shopStatus } from "@/lib/openingHours";
import { prisma } from "@/lib/prisma";
import { broadcast } from "@/lib/realtime/server";
import { chatTopic } from "@/lib/realtime/topics";
import { getShopsAvailability } from "@/lib/shopAvailability";
import { invalidateCache } from "@/lib/cache";

/**
 * One conversation per buyer and shop (Phase 4a). It pins what it is about
 * (the order or product it was last opened from), and order steps appear in it
 * as small system lines, so the chat reads as the story of the purchase.
 */

/** The order steps that leave a line in the chat, by the API's status words. */
const ORDER_EVENTS: Record<string, OrderEvent> = {
  order_placed: "placed",
  approved: "confirmed",
  ready_for_pickup: "ready",
  arrived: "arrived",
  completed: "collected",
  delivered: "collected",
  cancelled: "cancelled",
};
export type OrderEvent = "placed" | "confirmed" | "ready" | "arrived" | "collected" | "cancelled";

/** Who did it, so each side can read "You placed…" or "Mwila Fabrics marked it ready". */
export type EventActor = "buyer" | "shop" | "system" | "admin";

export interface OrderLineMeta {
  kind: "order_event";
  event: OrderEvent;
  orderId: string;
  code: string;
  actor: EventActor;
}

/** Product, order and location cards a person sends from the attach sheet. */
export type CardMeta =
  | { kind: "product"; productId: string }
  | { kind: "order"; orderId: string }
  | { kind: "location"; lat: number; lng: number; shop?: boolean };

export function invalidateChatCaches(chatId: string, participantIds: string[]) {
  invalidateCache(`chat:messages:${chatId}`);
  participantIds.forEach((id) => invalidateCache(`notif:${id}:messages`));
}

/** The conversation between exactly these two people, if there is one. */
export async function findPairChat(a: string, b: string) {
  const candidates = await prisma.chat.findMany({
    where: { isActive: true, AND: [{ participants: { some: { userId: a } } }, { participants: { some: { userId: b } } }] },
    select: { id: true, orderId: true, productId: true, _count: { select: { participants: true } } },
    orderBy: { lastMessageAt: "desc" },
    take: 5,
  });
  return candidates.find((c) => c._count.participants === 2) ?? null;
}

function lineText(event: OrderEvent, code: string) {
  // Stored as plain text for older screens and push previews; the new chat
  // words it for each reader from `meta`.
  return { placed: `Order ${code} placed`, confirmed: `Order ${code} confirmed`, ready: `Order ${code} is ready`, arrived: `Buyer is at the shop for ${code}`, collected: `Order ${code} collected`, cancelled: `Order ${code} cancelled` }[event];
}

/** Who a message is from. Buyers know the shop, not its owner, so a shop's messages and their alerts carry the shop's name. */
export async function senderFor(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { firstName: true, lastName: true, role: true, shops: { take: 1, select: { name: true } } } });
  if (!user) return null;
  const shopName = user.role === "ShopOwner" ? user.shops[0]?.name : undefined;
  return { name: shopName || `${user.firstName} ${user.lastName}`.trim(), role: user.role === "ShopOwner" ? ("ShopOwner" as const) : ("Customer" as const) };
}

/**
 * Leave a line for an order step in the buyer's chat with the shop. Only an
 * existing chat gets one: an order alone shouldn't fill Messages with chats
 * nobody wrote in. Opening the chat from the order backfills the story.
 */
export async function postOrderLine(update: { orderId: string; customerId: string; shopOwnerId?: string; status: string; actorId?: string }) {
  const event = ORDER_EVENTS[update.status];
  if (!event || !update.shopOwnerId) return;
  try {
    const chat = await findPairChat(update.customerId, update.shopOwnerId);
    if (!chat) return;
    const actor: EventActor = !update.actorId ? "system" : update.actorId === update.customerId ? "buyer" : update.actorId === update.shopOwnerId ? "shop" : "admin";
    // A message needs a sender; a line nobody wrote is filed under the shop.
    const senderId = actor === "buyer" ? update.customerId : update.shopOwnerId;
    const sender = await senderFor(senderId);
    if (!sender) return;
    const code = shortOrderId(update.orderId);
    const meta: OrderLineMeta = { kind: "order_event", event, orderId: update.orderId, code, actor };
    const message = await prisma.$transaction(async (tx) => {
      const created = await tx.message.create({
        data: { chatId: chat.id, senderId, senderRole: sender.role, senderName: sender.name, content: lineText(event, code), type: "System", isRead: true, meta: meta as unknown as Prisma.InputJsonValue },
      });
      await tx.chat.update({ where: { id: chat.id }, data: { lastMessageId: created.id, lastMessageAt: created.createdAt, orderId: update.orderId, productId: null } });
      return created;
    });
    invalidateChatCaches(chat.id, [update.customerId, update.shopOwnerId]);
    // The conversation channel only: the order already sent its own notification.
    await broadcast(chatTopic(chat.id), "new_message", { id: message.id, chatId: chat.id, senderId, senderName: sender.name, content: message.content, type: "system", timestamp: message.createdAt.toISOString() });
  } catch (error) {
    console.error("Order chat line failed:", error);
  }
}

/** What happened to an order so far, as the lines its chat would have had. */
function orderStory(order: { id: string; customerId: string; createdAt: Date; confirmedAt: Date | null; readyAt: Date | null; collectedAt: Date | null; cancelledAt: Date | null; cancelledBy: string | null }) {
  const steps: { event: OrderEvent; at: Date; actor: EventActor }[] = [{ event: "placed", at: order.createdAt, actor: "buyer" }];
  if (order.confirmedAt) steps.push({ event: "confirmed", at: order.confirmedAt, actor: "shop" });
  if (order.readyAt) steps.push({ event: "ready", at: order.readyAt, actor: "shop" });
  if (order.collectedAt) steps.push({ event: "collected", at: order.collectedAt, actor: "shop" });
  if (order.cancelledAt) {
    const by = (order.cancelledBy ?? "system").toLowerCase();
    steps.push({ event: "cancelled", at: order.cancelledAt, actor: by === "customer" || by === "buyer" ? "buyer" : by === "shop" ? "shop" : by === "admin" ? "admin" : "system" });
  }
  return steps;
}

/**
 * Pin an order or product to the chat. Pinning an order the chat hasn't
 * mentioned yet writes its story so far at the times it happened.
 */
export async function linkChat(chat: { id: string }, about: { orderId?: string; productId?: string }, pair: { customerId: string; shopOwnerId: string }) {
  if (about.orderId) {
    const order = await prisma.order.findFirst({
      where: { id: about.orderId, customerId: pair.customerId, shop: { ownerId: pair.shopOwnerId } },
      select: { id: true, customerId: true, createdAt: true, confirmedAt: true, readyAt: true, collectedAt: true, cancelledAt: true, cancelledBy: true },
    });
    if (!order) return false;
    const mentioned = await prisma.message.count({ where: { chatId: chat.id, type: "System", meta: { path: ["orderId"], equals: order.id } } });
    const [buyer, shop] = await Promise.all([senderFor(pair.customerId), senderFor(pair.shopOwnerId)]);
    const code = shortOrderId(order.id);
    await prisma.$transaction(async (tx) => {
      if (!mentioned && buyer && shop) {
        for (const step of orderStory(order)) {
          const byBuyer = step.actor === "buyer";
          const meta: OrderLineMeta = { kind: "order_event", event: step.event, orderId: order.id, code, actor: step.actor };
          await tx.message.create({
            data: { chatId: chat.id, senderId: byBuyer ? pair.customerId : pair.shopOwnerId, senderRole: byBuyer ? buyer.role : shop.role, senderName: byBuyer ? buyer.name : shop.name, content: lineText(step.event, code), type: "System", isRead: true, createdAt: step.at, meta: meta as unknown as Prisma.InputJsonValue },
          });
        }
      }
      await tx.chat.update({ where: { id: chat.id }, data: { orderId: order.id, productId: null } });
    });
    return true;
  }
  if (about.productId) {
    const product = await prisma.product.findFirst({ where: { id: about.productId, shop: { ownerId: pair.shopOwnerId } }, select: { id: true } });
    if (!product) return false;
    await prisma.chat.update({ where: { id: chat.id }, data: { productId: product.id, orderId: null } });
    return true;
  }
  return false;
}

/* ------------------------------------------------------------ Reading */

export interface ChatAboutOrder {
  kind: "order";
  id: string;
  code: string;
  status: string;
  total: number;
  /** "Chitenge fabric × 2", or "Chitenge fabric and 2 more". */
  items: string;
  photo: string | null;
}
export interface ChatAboutProduct {
  kind: "product";
  /** A service: the quick button says Book. */
  bookable: boolean;
  id: string;
  slug: string | null;
  name: string;
  price: number;
  photo: string | null;
  /** Null for services, which have no stock count. */
  stock: number | null;
  available: boolean;
}
export type ChatAbout = ChatAboutOrder | ChatAboutProduct;

export interface ChatShopInfo {
  id: string;
  name: string;
  logo: string | null;
  verified: boolean;
  marketName: string | null;
  /** "Open until 17:30"; null when the shop may not show it. */
  hours: string | null;
  phone: string | null;
}

const ORDER_STATUS: Record<string, string> = { OrderPlaced: "order_placed", Approved: "approved", ReadyForPickup: "ready_for_pickup", EnRoute: "en_route", Arrived: "arrived", AgentAssigned: "agent_assigned", DeliveryInProgress: "delivery_in_progress", Delivered: "delivered", Completed: "completed", Cancelled: "cancelled" };

export const ABOUT_SELECT = {
  order: { select: { id: true, status: true, total: true, items: { select: { productName: true, quantity: true, product: { select: { imagesUrl: true } } } } } },
  product: { select: { id: true, slug: true, name: true, price: true, imagesUrl: true, stock: true, isService: true, trackStock: true, isAvailable: true } },
} satisfies Prisma.ChatSelect;

type AboutRow = Prisma.ChatGetPayload<{ select: typeof ABOUT_SELECT }>;

export function aboutOf(chat: AboutRow): ChatAbout | null {
  if (chat.order) {
    const items = chat.order.items;
    const first = items[0];
    return {
      kind: "order",
      id: chat.order.id,
      code: shortOrderId(chat.order.id),
      status: ORDER_STATUS[chat.order.status] ?? "order_placed",
      total: Number(chat.order.total),
      items: !first ? "" : items.length === 1 ? `${first.productName} × ${first.quantity}` : `${first.productName} and ${items.length - 1} more`,
      photo: first?.product.imagesUrl[0] ?? null,
    };
  }
  if (chat.product) {
    const p = chat.product;
    return { kind: "product", id: p.id, slug: p.slug, name: p.name, price: Number(p.price), photo: p.imagesUrl[0] ?? null, stock: countsStock(p) ? p.stock : null, available: p.isAvailable, bookable: p.isService };
  }
  return null;
}

/** The shop side of each owner, with what a buyer may see of it right now. */
export async function shopsOfOwners(ownerIds: string[]): Promise<Map<string, ChatShopInfo>> {
  if (!ownerIds.length) return new Map();
  const shops = await prisma.shop.findMany({
    where: { ownerId: { in: ownerIds } },
    select: { id: true, ownerId: true, name: true, status: true, profileImageUrl: true, contactPhone: true, hours: true, location: { select: { name: true } }, specialDays: { where: { date: { gte: new Date(Date.now() - 86_400_000) } }, select: { date: true, isClosed: true, opensAt: true, closesAt: true } } },
  });
  const availability = await getShopsAvailability(shops.map((s) => s.id));
  const map = new Map<string, ChatShopInfo>();
  for (const s of shops) {
    if (map.has(s.ownerId)) continue;
    const a = availability.get(s.id);
    const specials = s.specialDays.map((d) => ({ date: d.date.toISOString().slice(0, 10), isClosed: d.isClosed, opensAt: d.opensAt, closesAt: d.closesAt }));
    map.set(s.ownerId, {
      id: s.id,
      name: s.name,
      logo: s.profileImageUrl || null,
      verified: s.status === "Verified",
      marketName: s.location?.name ?? null,
      hours: a?.trading ? (shopStatus(readShopWeek(s.hours), specials)?.label ?? null) : null,
      phone: a?.canViewContact ? s.contactPhone || null : null,
    });
  }
  return map;
}

/** Product and order cards in messages, resolved in one pass for the thread. */
export async function resolveCards(metas: CardMeta[]) {
  const productIds = metas.flatMap((m) => (m.kind === "product" ? [m.productId] : []));
  const orderIds = metas.flatMap((m) => (m.kind === "order" ? [m.orderId] : []));
  const [products, orders] = await Promise.all([
    productIds.length ? prisma.product.findMany({ where: { id: { in: productIds } }, select: { ...ABOUT_SELECT.product.select, shop: { select: { name: true } } } }) : [],
    orderIds.length ? prisma.order.findMany({ where: { id: { in: orderIds } }, select: ABOUT_SELECT.order.select }) : [],
  ]);
  return {
    products: new Map(products.map((p) => [p.id, { ...(aboutOf({ product: p, order: null }) as ChatAboutProduct), shopName: p.shop.name }])),
    orders: new Map(orders.map((o) => [o.id, aboutOf({ order: o, product: null }) as ChatAboutOrder])),
  };
}

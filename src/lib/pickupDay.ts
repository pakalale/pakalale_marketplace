import type { Prisma } from "@prisma/client";
import { closesOn, collectDays, type ShopHoursInput } from "@/lib/checkout";
import { collectText } from "@/lib/collectDay";
import { formatDate, shortOrderId } from "@/lib/format";
import { createNotification } from "@/lib/notifications";
import { readShopWeek } from "@/lib/openingHours";
import { prisma } from "@/lib/prisma";

/** Choosing another pickup day after ordering, from the days the shop is open. */

const CHANGE_CHOICES = 5;

/** Before the buyer is at the shop, and only for orders they collect. */
export const CAN_CHANGE_DAY = ["OrderPlaced", "Approved", "ReadyForPickup"] as const;

export const HOURS_SELECT = {
  hours: true,
  specialDays: { where: { date: { gte: new Date(Date.now() - 86_400_000) } }, select: { date: true, isClosed: true, opensAt: true, closesAt: true } },
} satisfies Prisma.ShopSelect;

export function hoursOf(shop: Prisma.ShopGetPayload<{ select: typeof HOURS_SELECT }>): ShopHoursInput {
  return { week: readShopWeek(shop.hours), specials: shop.specialDays.map((d) => ({ ...d, date: d.date.toISOString().slice(0, 10) })) };
}

export const dayKey = (date: Date) => date.toISOString().slice(0, 10);

/** The open days a buyer can move to, without the one already chosen. */
export function otherDays(hours: ShopHoursInput, current: string | null, now = new Date()) {
  return collectDays([hours], now, CHANGE_CHOICES + 1).filter((d) => d.date !== current).slice(0, CHANGE_CHOICES);
}

/** " Collect today by 17:30." for the ready alert; empty when there's no day, or it has passed. */
export async function collectSentence(shopId: string, collectBy: Date | null): Promise<string> {
  if (!collectBy) return "";
  const shop = await prisma.shop.findUnique({ where: { id: shopId }, select: HOURS_SELECT }).catch(() => null);
  const date = dayKey(collectBy);
  const text = collectText(date, shop ? closesOn(hoursOf(shop), date) : null);
  return text.startsWith("Collect") ? ` ${text}.` : "";
}

export class PickupDayError extends Error {
  constructor(message: string, public status: number, public code: string) {
    super(message);
  }
}

export async function changePickupDay(customerId: string, orderId: string, date: string) {
  const order = await prisma.order.findFirst({
    where: { id: orderId, customerId },
    select: { id: true, status: true, deliveryMethod: true, collectBy: true, customerName: true, customer: { select: { firstName: true } }, shop: { select: { ownerId: true, ...HOURS_SELECT } } },
  });
  // Someone else's order reads as missing, so ids can't be probed.
  if (!order) throw new PickupDayError("Order not found", 404, "NOT_FOUND");
  const open = (CAN_CHANGE_DAY as readonly string[]).includes(order.status);
  if (!open || order.deliveryMethod !== "Pickup") throw new PickupDayError("The pickup day can't be changed any more.", 409, "NOT_CHANGEABLE");
  const current = order.collectBy ? dayKey(order.collectBy) : null;
  if (date === current) return;
  if (!otherDays(hoursOf(order.shop), current).some((d) => d.date === date)) throw new PickupDayError("The shop isn't open for pickup that day. Choose another.", 409, "DAY_CLOSED");
  const moved = await prisma.order.updateMany({
    // Only from the step and day we just read: the shop may have cancelled a moment ago.
    where: { id: order.id, status: order.status, collectBy: order.collectBy },
    data: { collectBy: new Date(`${date}T00:00:00Z`) },
  });
  if (moved.count !== 1) throw new PickupDayError("The order changed just now. Look again.", 409, "ORDER_CHANGED");
  const day = (d: string) => formatDate(`${d}T12:00:00Z`);
  await createNotification({
    userId: order.shop.ownerId,
    type: "order",
    title: `New pickup day ${shortOrderId(order.id)}`,
    // Dates, not "tomorrow": the shop may read this a day later.
    message: `${order.customerName?.trim() || order.customer.firstName} will collect on ${day(date)}${current ? ` instead of ${day(current)}` : ""}.`,
    actionUrl: `/shop/orders/${order.id}`,
    relatedId: order.id,
  });
}

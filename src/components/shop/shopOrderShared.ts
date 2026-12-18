import type { PillTone } from "@/components/pk";
import { calendarDaysBetween, formatDate, formatRelative, formatTime, plural } from "@/lib/format";
import type { PaymentKey, ShopOrder } from "@/lib/shopOrders";

export type { ShopOrder, PaymentKey };

/** Where an order sits for the shop: waiting for its reply, in hand, or closed. */
export type OrderGroup = "new" | "active" | "completed" | "cancelled";

export function groupOf(o: ShopOrder): OrderGroup {
  if (o.status === "order_placed") return "new";
  if (o.status === "completed" || o.status === "delivered") return "completed";
  if (o.status === "cancelled") return "cancelled";
  return "active";
}

/** The pill: the design's words for the shop's side. */
export function pillOf(o: ShopOrder): { label: string; tone: PillTone } {
  switch (o.status) {
    case "order_placed":
      return { label: "New · reply now", tone: "warning" };
    case "approved":
      return { label: "Confirmed", tone: "info" };
    case "ready_for_pickup":
      return { label: "Ready for pickup", tone: "brand" };
    case "arrived":
      return { label: "Buyer at the shop", tone: "warning" };
    case "completed":
    case "delivered":
      return { label: "Completed", tone: "success" };
    case "cancelled":
      return { label: "Cancelled", tone: "danger" };
    default:
      return { label: "On the way", tone: "info" };
  }
}

/** Placed → Confirmed → Ready → Collected. */
export function stepOf(o: ShopOrder): number {
  switch (o.status) {
    case "order_placed":
    case "cancelled":
      return 0;
    case "approved":
      return 1;
    case "completed":
    case "delivered":
      return 3;
    default:
      return 2;
  }
}

/** "Passport photos, 4 copies × 1, Wooden frame × 2". */
export function itemsLine(o: ShopOrder) {
  return o.items.map((i) => `${i.name}${i.variantText ? ` (${i.variantText})` : ""} × ${i.quantity}`).join(", ");
}

/** "4 min ago" today, "Wed 11 Dec" before. */
export function whenPlaced(iso: string) {
  return calendarDaysBetween(iso, new Date()) === 0 ? formatRelative(iso) : formatDate(iso);
}

/** "Today", "Tomorrow", "Mon 16 Dec" for a YYYY-MM-DD day. */
export function dayText(date: string) {
  const noon = `${date}T12:00:00Z`;
  const days = calendarDaysBetween(new Date(), noon);
  return days === 0 ? "Today" : days === 1 ? "Tomorrow" : formatDate(noon);
}

/** "Collect today", "Collect tomorrow", "Collect by Mon 16 Dec". */
export function collectLine(date: string) {
  const day = dayText(date);
  return day === "Today" || day === "Tomorrow" ? `Collect ${day.toLowerCase()}` : `Collect by ${day}`;
}

/** Whole minutes until a time, never below 0. A module helper, so pages can tick it. */
export function minutesUntil(iso: string | null) {
  if (!iso) return null;
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 60_000));
}

/** "56 minutes", "1 minute". */
export function minutesText(n: number) {
  return plural(n, "minute");
}

const PAYMENT_WORDS: Record<PaymentKey, string> = {
  cash: "Cash",
  mobile_money: "Mobile money",
  airtel_money: "Airtel Money",
  mtn_momo: "MTN MoMo",
  zamtel_kwacha: "Zamtel Kwacha",
};

export function paymentWord(key: PaymentKey) {
  return PAYMENT_WORDS[key];
}

/** The line under a card: what's next, in a few words. */
export function footLine(o: ShopOrder) {
  switch (groupOf(o)) {
    case "new":
      return o.collectBy ? collectLine(o.collectBy) : "Waiting for your reply";
    case "active":
      if (o.status === "approved") return "Get it ready";
      if (o.status === "arrived") return `${o.buyer.firstName} is at the shop`;
      return "Waiting for the buyer";
    case "completed":
      return o.collectedAt ? `Collected ${whenPlaced(o.collectedAt)}${calendarDaysBetween(o.collectedAt, new Date()) === 0 ? "" : `, ${formatTime(o.collectedAt)}`}` : "Completed";
    default:
      return cancelLine(o);
  }
}

/** Why it was cancelled, in the shop's words. */
export function cancelLine(o: ShopOrder) {
  if (o.cancelledBy === "system") return "Not confirmed within the hour";
  const reason = o.cancellationReason && o.cancellationReason !== "No reason given" ? o.cancellationReason : null;
  if (o.cancelledBy === "buyer") return reason ? `${o.buyer.firstName} cancelled: ${reason}` : `${o.buyer.firstName} cancelled`;
  if (o.cancelledBy === "shop") return reason ? `You declined: ${reason}` : "You declined it";
  return reason ?? "Cancelled";
}

/** "passport photos", but "HP LAPTOP" stays as it is. */
export function softName(name: string) {
  // Only names written in sentence case ("Classy suits"); title-case names
  // ("Mini Cameras") and brands read wrong half-lowered, so they stay as typed.
  return /^[A-Z][^A-Z]*$/.test(name) ? name.charAt(0).toLowerCase() + name.slice(1) : name;
}

"use client";

import { useRouter } from "next/navigation";
import { DELIVERY_STEPS, PICKUP_STEPS, showToast, toDesignStatus, type DesignOrderStatus, type TrackerStep } from "@/components/pk";
import { calendarDaysBetween, formatDate, formatDateTime, formatTime, plural } from "@/lib/format";
import type { BuyerOrder } from "@/lib/buyerOrders";
import { useCartStore } from "@/store/cartStore";

export type { BuyerOrder };

/** The design's status for a buyer's order. */
export function designOf(order: BuyerOrder): DesignOrderStatus {
  return toDesignStatus(order.status, order.method);
}

const PAST: DesignOrderStatus[] = ["collected", "delivered", "cancelled"];

/** Active orders still need the buyer or the shop to do something; past ones are closed. */
export function isPast(order: BuyerOrder) {
  return PAST.includes(designOf(order));
}

export function stepsOf(order: BuyerOrder): TrackerStep[] {
  return order.method === "pickup" ? PICKUP_STEPS : DELIVERY_STEPS;
}

/** Where the order is on Placed → Confirmed → Ready → Collected. */
export function stepOf(order: BuyerOrder): number {
  const status = designOf(order);
  if (order.method === "delivery") {
    return { awaiting: 0, confirmed: 1, ready: 2, at_shop: 2, on_the_way: 3, collected: 4, delivered: 4, cancelled: 0 }[status];
  }
  return { awaiting: 0, confirmed: 1, ready: 2, at_shop: 2, on_the_way: 2, collected: 3, delivered: 3, cancelled: 0 }[status];
}

/** "Today, 10:24", or "Thu 12 Dec, 10:24". */
export function dayAndTime(value: string) {
  return `${calendarDaysBetween(value, new Date()) === 0 ? "Today" : formatDate(value)}, ${formatTime(value)}`;
}

/** The list's date: "Today, 10:24" for today's orders, else "Thu 12 Dec". */
export function listDate(value: string) {
  return calendarDaysBetween(value, new Date()) === 0 ? `Today, ${formatTime(value)}` : formatDate(value);
}

/** "Today", "Tomorrow", "Mon 16 Dec" for a YYYY-MM-DD day. */
export function collectDayText(date: string) {
  const noon = `${date}T12:00:00Z`;
  const days = calendarDaysBetween(new Date(), noon);
  return days === 0 ? "Today" : days === 1 ? "Tomorrow" : formatDate(noon);
}

export function itemCount(order: BuyerOrder) {
  return order.items.reduce((n, i) => n + i.quantity, 0);
}

/**
 * The card's one line: "Chitenge fabric × 2" with the market, "Power bank and
 * 1 more" with the item count, or the chosen options when there are some.
 */
export function itemSummary(order: BuyerOrder): { name: string; meta: (string | null)[] } {
  const [first] = order.items;
  if (!first) return { name: "Order", meta: [order.shop.name] };
  if (order.items.length > 1) {
    return { name: `${first.name} and ${order.items.length - 1} more`, meta: [order.shop.name, plural(itemCount(order), "item")] };
  }
  return {
    name: first.quantity > 1 ? `${first.name} × ${first.quantity}` : first.name,
    meta: [order.shop.name, first.variantText ?? order.shop.marketName ?? (first.quantity === 1 ? "× 1" : null)],
  };
}

const PAYMENT_WORDS: Record<BuyerOrder["payment"], string> = {
  cash: "Cash",
  mobile_money: "Mobile money",
  airtel_money: "Airtel Money",
  mtn_momo: "MTN MoMo",
  zamtel_kwacha: "Zamtel Kwacha",
};

export function paymentWord(key: BuyerOrder["payment"]) {
  return PAYMENT_WORDS[key];
}

/** "Cash at pickup", "Mobile money at pickup". */
export function paymentPlan(order: BuyerOrder) {
  return `${paymentWord(order.payment)} at pickup`;
}

/** Why it was cancelled, in the buyer's words. */
export function cancelReason(order: BuyerOrder): string {
  if (order.cancellationReason && order.cancellationReason !== "No reason given") return order.cancellationReason;
  if (order.cancelledBy === "buyer") return "You cancelled it";
  if (order.cancelledBy === "system") return "The shop didn't confirm in time";
  return "The shop cancelled it";
}

/** Who cancelled, for the order page's banner title. */
export function cancelTitle(order: BuyerOrder): string {
  if (order.cancelledBy === "buyer") return "You cancelled this order";
  if (order.cancelledBy === "shop") return `${order.shop.name} cancelled this order`;
  if (order.cancelledBy === "system") return `${order.shop.name} didn't confirm in time`;
  return "This order was cancelled";
}

/** The reasons on the cancel sheet; the chosen words are kept on the order and sent to the shop. */
export const CANCEL_REASONS = ["I ordered by mistake", "I found it somewhere else", "I can't collect in time", "Something else"];

/** Words for the review stars. */
export const STAR_WORDS = ["", "Poor", "Fair", "Okay", "Good", "Great"];

/** The review sheet's "What went well?" chips and the keys the API keeps. */
export const REVIEW_TAGS: { key: string; label: string }[] = [
  { key: "on_time", label: "On time" },
  { key: "friendly", label: "Friendly" },
  { key: "as_described", label: "As described" },
  { key: "good_price", label: "Good price" },
  { key: "easy_to_find", label: "Easy to find" },
];

/** Google Maps directions to the shop's pin, or a search for its address. */
export function shopDirections(shop: BuyerOrder["shop"]): string | null {
  if (shop.location) return `https://www.google.com/maps/dir/?api=1&destination=${shop.location.lat},${shop.location.lng}`;
  if (shop.address) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${shop.address}, Zambia`)}`;
  return null;
}

/** "Cash, Sat 30 Nov 14:10". */
export function paidLine(order: BuyerOrder) {
  const word = paymentWord(order.paidWith ?? order.payment);
  return order.collectedAt ? `${word}, ${formatDateTime(order.collectedAt).replace(", ", " ")}` : word;
}

/**
 * Buy again: the same items back in the cart, then the cart, which checks
 * today's price and stock before anything is ordered.
 */
export function useBuyAgain() {
  const router = useRouter();
  const addItem = useCartStore((s) => s.addItem);
  return (order: BuyerOrder) => {
    for (const item of order.items) {
      addItem(
        {
          productId: item.productId,
          name: item.name,
          image: item.photo ?? undefined,
          price: item.unitPrice,
          // The cart check replaces this with the stock there is now.
          stock: item.quantity,
          shopId: order.shop.id,
          shopName: order.shop.name,
          variantId: item.variantId ?? undefined,
          variantLabel: item.variantText ?? undefined,
        },
        item.quantity
      );
    }
    showToast(`${plural(itemCount(order), "item")} added to your cart`);
    router.push("/cart");
  };
}

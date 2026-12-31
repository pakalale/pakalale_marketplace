import type { ElementType, ReactNode } from "react";
import { LOW_STOCK, stockWords } from "@/lib/stockCount";
import { cn } from "@/lib/utils";

/**
 * One meaning per colour, everywhere:
 * warning = waiting on someone · brand = ready, your turn · info = in progress ·
 * success = done · danger = stopped · neutral = not live · promo/sale = money off.
 */
export type PillTone = "neutral" | "brand" | "success" | "warning" | "danger" | "info" | "promo" | "solid" | "sale";

interface StatusPillProps {
  tone?: PillTone;
  /** One or two words, sentence case. The word carries the meaning, not the colour. */
  children: ReactNode;
  icon?: ElementType;
  className?: string;
}

export function StatusPill({ tone = "neutral", children, icon: Icon, className }: StatusPillProps) {
  return (
    <span className={cn("pk-pill", tone !== "neutral" && `pk-pill-${tone}`, className)}>
      {Icon && <Icon className="pk-ico-sm" aria-hidden />}
      {children}
    </span>
  );
}

/**
 * The design's order statuses and their colours, shared by buyers, shops and
 * admins: Awaiting shop → Confirmed → Ready for pickup → (At the shop) →
 * Collected, or On the way → Delivered for delivery, or Cancelled. "At the
 * shop" is the buyer saying they've arrived (Davy's question 1).
 */
export type DesignOrderStatus = "awaiting" | "confirmed" | "ready" | "at_shop" | "on_the_way" | "collected" | "delivered" | "cancelled";

const ORDER_STATUS: Record<DesignOrderStatus, { label: string; tone: PillTone }> = {
  awaiting: { label: "Awaiting shop", tone: "warning" },
  confirmed: { label: "Confirmed", tone: "info" },
  ready: { label: "Ready for pickup", tone: "brand" },
  at_shop: { label: "At the shop", tone: "brand" },
  on_the_way: { label: "On the way", tone: "info" },
  collected: { label: "Collected", tone: "success" },
  delivered: { label: "Delivered", tone: "success" },
  cancelled: { label: "Cancelled", tone: "danger" },
};

export function OrderStatusPill({ status, className }: { status: DesignOrderStatus; className?: string }) {
  const s = ORDER_STATUS[status];
  return (
    <StatusPill tone={s.tone} className={className}>
      {s.label}
    </StatusPill>
  );
}

export function orderStatusLabel(status: DesignOrderStatus) {
  return ORDER_STATUS[status].label;
}

/**
 * The database's nine statuses in the design's words (question 1). A pickup
 * order the shop has handed over reads as Collected even before the buyer
 * confirms it.
 */
export function toDesignStatus(status: string, deliveryMethod?: string | null): DesignOrderStatus {
  const pickup = !deliveryMethod || deliveryMethod === "pickup" || deliveryMethod === "Pickup";
  switch (status) {
    case "order_placed":
      return "awaiting";
    case "approved":
      return "confirmed";
    case "ready_for_pickup":
      return "ready";
    case "arrived":
      return "at_shop";
    case "en_route":
    case "agent_assigned":
    case "delivery_in_progress":
      return "on_the_way";
    case "delivered":
    case "completed":
      return pickup ? "collected" : "delivered";
    case "cancelled":
      return "cancelled";
    default:
      return "awaiting";
  }
}

/** Stock under a price: a coloured dot and words ("12 in stock", "Only 3 left", "Sold out"), not a pill. `of` names the version it counts: "Only 2 left in White". */
export function StockLabel({ stock, lowAt = LOW_STOCK, of, className }: { stock: number; lowAt?: number; of?: string | null; className?: string }) {
  const n = Number(stock ?? 0);
  const tone = !Number.isFinite(n) || n <= 0 ? "pk-stock-out" : n <= lowAt ? "pk-stock-low" : "pk-stock-in";
  return <span className={cn("pk-stock", tone, className)}>{stockWords(n, { lowAt, of })}</span>;
}

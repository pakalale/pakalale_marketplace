import type { ElementType, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { formatDateTime, formatMoney, shortOrderId } from "@/lib/format";
import { Picture } from "./Commerce";
import { Meta } from "./Identity";
import { OrderStatusPill, type DesignOrderStatus } from "./StatusPill";

/* ---------------------------------------------------------------- Tracker */

export interface TrackerStep {
  label: string;
  /** Timeline only: the full sentence and the time. */
  detail?: ReactNode;
  time?: string;
}

interface TrackerProps {
  steps: TrackerStep[];
  /** Index of the current step; earlier ones are done. */
  current: number;
  className?: string;
}

/** Pickup steps: Placed → Confirmed → Ready → Collected. */
export const PICKUP_STEPS: TrackerStep[] = [
  { label: "Placed" },
  { label: "Confirmed" },
  { label: "Ready" },
  { label: "Collected" },
];

/** Delivery steps swap in "Out for delivery" and "Delivered". */
export const DELIVERY_STEPS: TrackerStep[] = [
  { label: "Placed" },
  { label: "Confirmed" },
  { label: "Ready" },
  { label: "Out for delivery" },
  { label: "Delivered" },
];

function stepState(i: number, current: number) {
  return i < current ? "done" : i === current ? "now" : "todo";
}

/** Top of the order page: short labels in a row. Green done, a ring on the current step. */
export function OrderTracker({ steps, current, className }: TrackerProps) {
  return (
    <ol className={cn("pk-track m-0 list-none p-0", className)} aria-label={`Step ${current + 1} of ${steps.length}: ${steps[current]?.label}`}>
      {steps.map((s, i) => {
        const st = stepState(i, current);
        return (
          <li key={s.label} className={cn("pk-track-step", st === "done" && "pk-track-done", st === "now" && "pk-track-now")}>
            <span className="pk-track-dot" />
            <span className="pk-track-label">{s.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** For the order card: the dots, and which step it is on in words. */
export function OrderTrackerCompact({ steps, current, className }: TrackerProps) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="pk-track pk-track-compact" aria-hidden>
        {steps.map((s, i) => {
          const st = stepState(i, current);
          return (
            <div key={s.label} className={cn("pk-track-step", st === "done" && "pk-track-done", st === "now" && "pk-track-now")}>
              <span className="pk-track-dot" />
            </div>
          );
        })}
      </div>
      <span className="text-caption text-ink-muted">
        Step {current + 1} of {steps.length}: <b className="font-semibold text-ink">{steps[current]?.label}</b>
      </span>
    </div>
  );
}

/** The order page's timeline: full sentences and times, newest step last. */
export function OrderTimeline({ steps, current, className }: TrackerProps) {
  return (
    <ol className={cn("pk-timeline m-0 list-none p-0", className)}>
      {steps.map((s, i) => {
        const st = stepState(i, current);
        return (
          <li key={s.label} className={cn("pk-tl", st === "done" && "pk-tl-done", st === "now" && "pk-tl-now", st === "todo" && "pk-tl-todo")}>
            <span className="pk-track-dot" />
            <div className="flex flex-col gap-0.5">
              <span className="pk-tl-title">{s.label}</span>
              {s.detail && <span className="text-body-sm text-ink-muted">{s.detail}</span>}
              {s.time && <span className="text-caption text-ink-muted">{s.time}</span>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/* ---------------------------------------------------------------- Order card */

export interface OrderCardData {
  id: string;
  createdAt: string | Date;
  status: DesignOrderStatus;
  method: "pickup" | "delivery";
  items: { name: string; quantity: number; photo?: string | null; price: number }[];
  shopName: string;
  marketName?: string | null;
  /** "Pay cash at pickup", "Paid with Airtel Money". */
  payment: string;
  paymentIcon?: ElementType;
}

interface OrderCardProps {
  order: OrderCardData;
  steps?: TrackerStep[];
  current?: number;
  /** The ONE next action for this status (Directions, Confirm order, Write a review). */
  action?: ReactNode;
  className?: string;
}

/** One order in a list, collapsed; the full details live on the order page. */
export function OrderCard({ order: o, steps, current, action, className }: OrderCardProps) {
  const shown = o.items.slice(0, 2);
  const more = o.items.length - shown.length;
  const PayIcon = o.paymentIcon;
  return (
    <article className={cn("pk-order", className)}>
      <div className="pk-order-top">
        <div>
          <div className="pk-order-id">Order {shortOrderId(o.id)}</div>
          <Meta items={[formatDateTime(o.createdAt), o.method === "pickup" ? "Pickup" : "Delivery"]} />
        </div>
        <OrderStatusPill status={o.status} />
      </div>
      {steps && typeof current === "number" && o.status !== "cancelled" && <OrderTrackerCompact steps={steps} current={current} />}
      {shown.map((item, i) => (
        <div className="pk-order-items" key={`${item.name}-${i}`}>
          <Picture src={item.photo} alt={item.name} sizes="48px" />
          <div className="min-w-0 flex-1">
            <div className="pk-strip-name">
              {item.name} × {item.quantity}
            </div>
            <Meta items={[o.shopName, o.marketName]} />
          </div>
          <span className="pk-price">{formatMoney(item.price * item.quantity)}</span>
        </div>
      ))}
      {more > 0 && <span className="text-caption text-ink-muted">+ {more} more</span>}
      <div className="pk-order-foot">
        <span className="pk-meta">
          {PayIcon && <PayIcon className="pk-ico-sm" aria-hidden />}
          <span>{o.payment}</span>
        </span>
        {action}
      </div>
    </article>
  );
}

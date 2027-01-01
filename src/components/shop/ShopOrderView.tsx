"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useKept } from "@/lib/pageMemory";
import { Icons } from "@/components/icons";
import {
  Avatar,
  Banner,
  Button,
  EmptyState,
  IconButton,
  Menu,
  OrderTracker,
  PICKUP_STEPS,
  Picture,
  Skeleton,
  StatusPill,
  showToast,
  type MenuAction,
} from "@/components/pk";
import { formatDateTime, formatMoney, formatNumber, shortOrderId } from "@/lib/format";
import { reviewTagLabels } from "@/lib/reviewTags";
import { timeAndDay } from "@/lib/replyLimit";
import { cn } from "@/lib/utils";
import { useNotificationStore } from "@/store/notificationStore";
import { useAuthStore } from "@/store/authStore";
import { DeclineSheet, useMessageBuyer, useOrderSteps } from "./OrderActions";
import { ShopDesktopBar } from "./ShopHome";
import {
  cancelLine,
  dayText,
  minutesText,
  minutesUntil,
  paymentWord,
  pillOf,
  softName,
  stepOf,
  whenPlaced,
  type PaymentKey,
  type ShopOrder,
} from "./shopOrderShared";
import { useOwnShop } from "./useOwnShop";

const COUNTER_PAYMENTS: PaymentKey[] = ["cash", "airtel_money", "mtn_momo", "zamtel_kwacha"];

export function ShopOrderView({ orderId }: { orderId: string }) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const shop = useOwnShop(user?.id);
  const [order, setOrder] = useKept<ShopOrder | null>(`shop-order:${orderId}`, null);
  const [state, setState] = useState<"loading" | "ready" | "error" | "missing">(order ? "ready" : "loading");
  const [attempt, setAttempt] = useState(0);
  const [declining, setDeclining] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    const load = () =>
      fetch(`/api/shop/orders/${orderId}`, { cache: "no-store" })
        .then(async (r) => {
          if (r.status === 404) return "missing" as const;
          if (!r.ok) throw new Error("order");
          const data = (await r.json()) as { order: ShopOrder; unreadCount?: number };
          // Opening the order read its alerts.
          if (typeof data.unreadCount === "number") useNotificationStore.getState().setUnreadCount(data.unreadCount);
          return data;
        })
        .then((d) => {
          if (!active) return;
          if (d === "missing") return setState("missing");
          setOrder(d.order);
          setState("ready");
        })
        .catch(() => active && setState((s) => (s === "ready" ? s : "error")));
    void load();
    const onShow = () => document.visibilityState === "visible" && void load();
    const onReview = (e: Event) => {
      const detail = (e as CustomEvent<{ orderId?: string }>).detail;
      if (detail?.orderId === orderId) void load();
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("order-status-changed", onShow);
    window.addEventListener("review-submitted", onReview);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("order-status-changed", onShow);
      window.removeEventListener("review-submitted", onReview);
    };
  }, [orderId, attempt, setOrder]);

  // The reply countdown moves while the page is open.
  const waiting = order?.status === "order_placed";
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, [waiting]);

  const reload = () => setAttempt((n) => n + 1);
  const { busy, confirm, markReady } = useOrderSteps((_, to) => {
    if (to) setOrder((o) => (o ? { ...o, status: to } : o));
    reload();
  });
  const { opening, open: message } = useMessageBuyer();

  const title = order ? `Order ${shortOrderId(order.id)}` : "Order";
  const handover = order && (order.status === "ready_for_pickup" || order.status === "arrived") && order.method === "pickup";
  const canCancel = order && ["order_placed", "approved", "ready_for_pickup", "arrived"].includes(order.status);

  const menu: MenuAction[] = order
    ? [
        { label: `Message ${order.buyer.firstName}`, icon: Icons.messages, onSelect: () => void message(order, user?.id) },
        ...(order.buyer.phone ? [{ label: `Call ${order.buyer.firstName}`, icon: Icons.call, onSelect: () => window.location.assign(`tel:${order.buyer.phone}`) }] : []),
        ...(canCancel && order.status !== "order_placed" ? [{ label: "Cancel order", icon: Icons.close, danger: true, onSelect: () => setDeclining(true) }] : []),
      ]
    : [];

  const header = (
    <header className="pk-topbar pk-topbar-back pk-shell-mobile-only">
      <IconButton
        icon={Icons.back}
        label="Back to orders"
        onClick={() => (window.history.length > 1 ? router.back() : router.replace("/shop/orders"))}
      />
      <h1 className="pk-topbar-title">{title}</h1>
      {order && (handover ? <IconButton icon={Icons.messages} label={`Message ${order.buyer.firstName}`} onClick={() => void message(order, user?.id)} /> : <Menu trigger={<IconButton icon={Icons.more} label="More" />} items={menu} />)}
    </header>
  );

  let body: ReactNode;
  let footer: ReactNode = null;
  if (state === "loading") {
    body = (
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading the order">
        <Skeleton className="h-[200px] rounded-[var(--radius-lg)]" />
        <Skeleton className="h-[120px] rounded-[var(--radius-lg)]" />
        <Skeleton className="h-[220px] rounded-[var(--radius-lg)]" />
      </div>
    );
  } else if (state === "error") {
    body = (
      <Banner tone="danger" title="This order didn't load" actions={<Button size="sm" onClick={() => { setState("loading"); reload(); }}>Try again</Button>}>
        Check your connection, then try again.
      </Banner>
    );
  } else if (state === "missing" || !order) {
    body = (
      <EmptyState icon={Icons.ordersShop} title="This order isn't in your shop" action={<Button href="/shop/orders">Back to orders</Button>}>
        Check the order number, or look in your orders.
      </EmptyState>
    );
  } else if (handover) {
    body = (
      <Handover
        order={order}
        // Shown at once: the reload behind it can take a few seconds.
        onDone={(paid) => {
          setOrder((o) => (o ? { ...o, status: "completed", paidWith: paid, collectedAt: new Date().toISOString() } : o));
          reload();
        }}
      />
    );
  } else {
    const o = order;
    body = (
      <>
        <StatusCard order={o} />
        <BuyerCard order={o} onMessage={() => void message(o, user?.id)} messaging={opening} />
        <OrderCard order={o} />
      </>
    );
    if (o.status === "order_placed") {
      footer = (
        <>
          <Button className="flex-1" onClick={() => setDeclining(true)}>
            Decline
          </Button>
          <Button variant="primary" className="flex-[2]" loading={busy === `${o.id}:approved`} onClick={() => void confirm(o)}>
            Confirm order
          </Button>
        </>
      );
    } else if (o.status === "approved" && o.method === "pickup") {
      footer = (
        <Button variant="primary" className="flex-1" loading={busy === `${o.id}:ready_for_pickup`} onClick={() => void markReady(o)}>
          Mark ready for pickup
        </Button>
      );
    }
  }

  return (
    <>
      {header}
      <ShopDesktopBar shop={shop} />
      <div className={cn("mx-auto flex w-full max-w-[640px] flex-col gap-3 px-4 pt-3 lg:gap-4 lg:pt-6", footer || handover ? "pb-28 lg:pb-10" : "pb-10")}>
        <div className="hidden flex-col gap-3 lg:flex">
          <Link href="/shop/orders" className="inline-flex w-fit items-center gap-1 text-body-sm font-medium text-ink-brand hover:underline">
            <ArrowLeft className="pk-ico-sm" aria-hidden />
            Orders
          </Link>
          <div className="flex items-center justify-between gap-4">
            <h1 className="m-0 text-headline text-ink">{title}</h1>
            {order && menu.length > 0 && <Menu trigger={<IconButton icon={Icons.more} label="More" />} items={menu} />}
          </div>
        </div>
        {body}
        {footer && <div className="hidden gap-3 lg:flex lg:justify-end [&>*]:lg:flex-none">{footer}</div>}
      </div>
      {footer && (
        <div className="fixed inset-x-0 bottom-0 z-[var(--z-nav)] flex gap-3 border-t border-line bg-surface px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 lg:hidden">{footer}</div>
      )}
      {declining && order && <DeclineSheet order={order} onClose={() => setDeclining(false)} onDone={() => { setDeclining(false); reload(); }} />}
    </>
  );
}

function Card({ children, className, labelledBy }: { children: ReactNode; className?: string; labelledBy?: string }) {
  return (
    <section className={cn("flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4", className)} aria-labelledby={labelledBy}>
      {children}
    </section>
  );
}

/** What's happening, what to do, and the steps. */
function StatusCard({ order: o }: { order: ShopOrder }) {
  const pill = pillOf(o);
  const first = o.buyer.firstName;
  const what = o.items.length === 1 ? softName(o.items[0].name) : `${formatNumber(o.items.reduce((n, i) => n + i.quantity, 0))} items`;
  const left = minutesUntil(o.confirmBy);
  const by = o.collectBy ? dayText(o.collectBy) : null;
  let heading: string;
  let text: ReactNode = null;
  switch (o.status) {
    case "order_placed":
      heading = `${first} wants ${what}`;
      text = (
        <>
          Confirm if you can have it ready{by ? ` by ${by === "Today" || by === "Tomorrow" ? by.toLowerCase() : by}` : ""}.{" "}
          {left !== null && (left > 60 && o.confirmBy ? `If you don't reply by ${timeAndDay(o.confirmBy)}, it cancels.` : left > 0 ? `If you don't reply in ${minutesText(left)}, it cancels.` : "It's about to cancel. Reply now.")}
        </>
      );
      break;
    case "approved":
      heading = `Get it ready for ${first}`;
      text = `When it's set aside, mark it ready. ${first} gets a pickup code to show you.`;
      break;
    case "completed":
    case "delivered":
      heading = `Collected by ${first}`;
      text = `Paid: ${paymentWord(o.paidWith ?? o.payment)}${o.collectedAt ? `, ${formatDateTime(o.collectedAt)}` : ""}.`;
      break;
    case "cancelled":
      heading = o.cancelledBy === "shop" ? "You declined this order" : o.cancelledBy === "buyer" ? `${first} cancelled this order` : o.cancelledBy === "system" ? "This order cancelled itself" : "This order was cancelled";
      text = o.cancelledBy === "system" ? `It wasn't confirmed in time, so ${first} was told and nothing was taken from your stock.` : cancelLine(o);
      break;
    default:
      heading = `${first} is on the way`;
  }
  const time = o.status === "order_placed" ? whenPlaced(o.createdAt) : o.status === "cancelled" && o.cancelledAt ? whenPlaced(o.cancelledAt) : whenPlaced(o.createdAt);
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <StatusPill tone={pill.tone}>{pill.label}</StatusPill>
        <span className="text-caption text-ink-muted">{time}</span>
      </div>
      <h2 className="m-0 text-title font-semibold text-ink">{heading}</h2>
      {text && <p className="m-0 text-body text-ink-muted">{text}</p>}
      {o.status !== "cancelled" && o.method === "pickup" && <OrderTracker steps={PICKUP_STEPS} current={stepOf(o)} className="mt-1" />}
      {o.review && (
        <div className="flex flex-col gap-1 rounded-[var(--radius-md)] bg-fill-muted p-3">
          {/* The shop's own stars, then the ones each item got. */}
          {[{ productId: "shop", rating: o.review.rating }, ...(o.review.items ?? [])].map((r) => (
            <span key={r.productId} className="flex items-center justify-between gap-3 text-body-sm">
              <span className="min-w-0 truncate text-ink">{r.productId === "shop" ? "Your shop" : o.items.find((i) => i.productId === r.productId)?.name}</span>
              <span className="flex-none text-amber-500" role="img" aria-label={`${r.rating} out of 5 stars`}>
                {"★".repeat(r.rating)}
                <span className="text-ink-disabled">{"★".repeat(5 - r.rating)}</span>
              </span>
            </span>
          ))}
          {o.review.comment && <span className="text-body-sm text-ink">{o.review.comment}</span>}
          {reviewTagLabels(o.review.tags ?? []).length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {reviewTagLabels(o.review.tags).map((tag) => (
                <span key={tag} className="rounded-full bg-fill-muted px-2 py-0.5 text-caption text-ink-muted">
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function BuyerCard({ order: o, onMessage, messaging }: { order: ShopOrder; onMessage: () => void; messaging: boolean }) {
  return (
    <Card>
      <div className="flex items-center gap-3">
        <Avatar name={o.buyer.name} src={o.buyer.avatar} size="md" />
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-body font-semibold text-ink">{o.buyer.name}</span>
          <span className="text-caption text-ink-muted">
            {o.buyer.ordersWithShop > 1 ? `${formatNumber(o.buyer.ordersWithShop)} orders with you` : "First order with you"} · Joined {o.buyer.joinedYear}
          </span>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Button size="sm" icon={Icons.messages} loading={messaging} onClick={onMessage} className={cn(!o.buyer.phone && "col-span-2")}>
          Message
        </Button>
        {o.buyer.phone && (
          <Button size="sm" icon={Icons.call} href={`tel:${o.buyer.phone}`} external>
            Call
          </Button>
        )}
      </div>
    </Card>
  );
}

function OrderCard({ order: o }: { order: ShopOrder }) {
  const notes = [...new Set(o.items.map((i) => i.pickupNote).filter(Boolean))];
  return (
    <Card labelledBy="order-items">
      <h2 id="order-items" className="m-0 text-body font-semibold text-ink">
        Order {shortOrderId(o.id)}
      </h2>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {o.items.map((i, n) => (
          <li key={`${i.productId}-${n}`} className="flex items-start gap-3">
            <Picture src={i.photo} alt="" sizes="48px" className="size-12 flex-none rounded-[var(--radius-sm)]" />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-body text-ink">{i.name}</span>
              <span className="text-caption text-ink-muted">
                {i.variantText ? `${i.variantText} · ` : ""}× {formatNumber(i.quantity)}
              </span>
            </div>
            <span className="flex-none text-body font-semibold text-ink">{formatMoney(i.unitPrice * i.quantity)}</span>
          </li>
        ))}
      </ul>
      <dl className="m-0 flex flex-col gap-1 border-t border-line pt-3 text-body-sm">
        {o.collectBy && o.status !== "cancelled" && <Row label="Pickup day">{dayText(o.collectBy)}</Row>}
        <Row label="Payment">{o.paidWith ? `${paymentWord(o.paidWith)}, paid` : `${paymentWord(o.payment)} at pickup`}</Row>
        {o.note && <Row label="Buyer's note">{o.note}</Row>}
        {notes.length > 0 && <Row label="Your pickup note">{notes.join(" ")}</Row>}
      </dl>
      <div className="flex items-center justify-between border-t border-line pt-3">
        <span className="text-body font-semibold text-ink">{o.status === "completed" ? "You got" : o.status === "cancelled" ? "Order total" : "You get at pickup"}</span>
        <span className="text-body font-semibold text-ink">{formatMoney(o.total)}</span>
      </div>
    </Card>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="flex-none text-ink-muted">{label}</dt>
      <dd className="m-0 min-w-0 text-right text-ink">{children}</dd>
    </div>
  );
}

/** Hand over at the counter: take the payment, type the buyer's code, mark it collected. */
function Handover({ order: o, onDone }: { order: ShopOrder; onDone: (paidWith: PaymentKey | null) => void }) {
  const [paidWith, setPaidWith] = useState<PaymentKey | null>(o.payment === "mobile_money" ? null : o.payment);
  const [code, setCode] = useState(["", "", "", ""]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(o.hasCode && o.codeTriesLeft <= 0);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const first = o.buyer.firstName;
  const full = code.join("");

  // For pickup, the handover is only active once the code is typed. The button
  // stays grayed out until then, even if a payment was already chosen.
  const needsCode = o.method === "pickup";
  const codeFilled = !needsCode || full.length === 4;
  const ready = Boolean(paidWith) && codeFilled && !locked;

  const type = (i: number, raw: string) => {
    const digits = raw.replace(/\D/g, "");
    if (!digits) {
      setCode((c) => Object.assign([...c], { [i]: "" }));
      return;
    }
    // A pasted code fills the boxes from here on.
    setCode((c) => {
      const next = [...c];
      for (let k = 0; k < digits.length && i + k < 4; k++) next[i + k] = digits[k];
      return next;
    });
    setError(null);
    boxes.current[Math.min(3, i + digits.length)]?.focus();
  };

  const submit = async () => {
    if (!ready) return;
    setSaving(true);
    setError(null);
    const r = await fetch("/api/orders", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: o.id, status: "completed", paymentMethod: paidWith, ...(needsCode ? { pickupCode: full } : {}) }),
    }).catch(() => null);
    const d = (await r?.json().catch(() => null)) as { error?: string; code?: string; triesLeft?: number } | null;
    setSaving(false);
    if (r?.ok) {
      showToast(`Collected. ${formatMoney(o.total)} is in your sales.`);
      onDone(paidWith);
      return;
    }
    if (d?.code === "WRONG_CODE") {
      boxes.current[0]?.focus();
      boxes.current[0]?.select();
      if (!d.triesLeft) setLocked(true);
      setError(d.triesLeft ? `That code doesn't match this order. ${d.triesLeft === 1 ? "1 try" : `${d.triesLeft} tries`} left.` : null);
      return;
    }
    if (d?.code === "CODE_LOCKED") return setLocked(true);
    if (d?.code === "PICKUP_CODE_NOT_READY") {
      setError("The buyer needs to mark that they are at the shop before you can collect this order.");
      return;
    }
    setError(r?.status === 409 ? "This order changed. Go back to your orders and look again." : (d?.error ?? "Couldn't save. Try again."));
  };

  const itemsText = o.items.length === 1 ? `${o.items[0].name}${o.items[0].quantity > 1 ? ` × ${o.items[0].quantity}` : ""}` : `${o.items.length} items`;
  const pill = pillOf(o);

  return (
    <>
      <Card>
        <div className="flex items-center justify-between gap-3">
          <StatusPill tone={pill.tone}>{pill.label}</StatusPill>
          {o.readyAt && <span className="text-caption text-ink-muted">Ready since {whenPlaced(o.readyAt)}</span>}
        </div>
        <h2 className="m-0 text-title font-semibold text-ink">Hand over to {first}</h2>
        {o.collectBy && <p className="m-0 text-body text-ink-muted">Pickup day: {dayText(o.collectBy)}</p>}
        <OrderTracker steps={PICKUP_STEPS} current={2} className="mt-1" />
      </Card>

      <Card labelledBy="take-payment">
        <h2 id="take-payment" className="m-0 text-body font-semibold text-ink">
          1. Take the payment
        </h2>
        <div className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 text-body-sm text-ink-muted">{itemsText}</span>
          <span className="flex-none text-headline font-semibold text-ink">{formatMoney(o.total)}</span>
        </div>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="take-payment">
          {COUNTER_PAYMENTS.map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={paidWith === p}
              onClick={() => setPaidWith(p)}
              className="pk-chip min-h-11"
            >
              <span>{paymentWord(p)}</span>
            </button>
          ))}
        </div>
        {o.payment === "mobile_money" && !paidWith && <p className="pk-help m-0">{first} said they&rsquo;d pay by mobile money. Choose the network once it&rsquo;s paid.</p>}
      </Card>

      <Card labelledBy="type-code">
        <h2 id="type-code" className="m-0 text-body font-semibold text-ink">
          2. Type the buyer&rsquo;s pickup code
        </h2>
        {locked ? (
          <Banner tone="danger" title="Too many wrong codes">
            Ask {first} to show the code in their Pakalale app, or contact support.
          </Banner>
        ) : (
          <>
            {needsCode ? (
              <p className="m-0 text-body-sm text-ink-muted">{first} can see the code on the order page. Type it to complete the handover.</p>
            ) : (
              <p className="m-0 text-body-sm text-ink-muted">
                This pickup order does not have a pickup code yet. Ask {o.buyer.firstName} to mark the order as at the shop in their app so the code appears here.
              </p>
            )}
            <div className="grid max-w-[340px] grid-cols-4 gap-2">
              {code.map((d, i) => (
                <input
                  key={i}
                  ref={(el) => {
                    boxes.current[i] = el;
                  }}
                  inputMode="numeric"
                  autoComplete={i === 0 ? "one-time-code" : "off"}
                  aria-label={`Code digit ${i + 1}`}
                  value={d}
                  onChange={(e) => type(i, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Backspace" && !code[i] && i > 0) boxes.current[i - 1]?.focus();
                    if (e.key === "Enter") void submit();
                  }}
                  className={cn(
                    "h-14 w-full rounded-[var(--radius-md)] border bg-surface text-center text-headline font-semibold text-ink outline-none focus:border-ink-brand focus:ring-2 focus:ring-[var(--focus-ring,rgba(0,37,131,.25))]",
                    error ? "border-danger" : "border-line-strong"
                  )}
                />
              ))}
            </div>
            <p className="pk-help m-0">
              {needsCode
                ? "Enter all 4 digits, then tap Mark as collected."
                : "The code field is here when the order gets one."}
            </p>
          </>
        )}
        {error && (
          <p className="pk-help pk-help-error m-0" role="alert">
            <Icons.error className="pk-ico-sm" aria-hidden />
            <span>{error}</span>
          </p>
        )}
      </Card>

      <div className="fixed inset-x-0 bottom-0 z-[var(--z-nav)] flex gap-3 border-t border-line bg-surface px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 lg:static lg:z-auto lg:justify-end lg:border-0 lg:bg-transparent lg:p-0">
        <Button variant="primary" className="flex-1 lg:flex-none" disabled={!ready} loading={saving} onClick={() => void submit()}>
          Mark as collected
        </Button>
      </div>
    </>
  );
}

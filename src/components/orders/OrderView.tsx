"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useKept } from "@/lib/pageMemory";
import { DesktopBar, useMessageShop } from "@/components/discover/shared";
import { DiscoverProductGrid } from "@/components/discover/ProductBrowser";
import { Icons } from "@/components/icons";
import {
  Avatar,
  Banner,
  Button,
  Chip,
  IconButton,
  LogoSlot,
  Menu,
  Meta,
  OrderStatusPill,
  OrderTimeline,
  OrderTracker,
  Picture,
  Radio,
  SheetOrDialog,
  Skeleton,
  TextArea,
  TopBar,
  VerifiedTick,
  showToast,
} from "@/components/pk";
import { formatDate, formatDateTime, formatMoney, formatTime, shortOrderId } from "@/lib/format";
import type { DiscoverProduct } from "@/lib/discover";
import { clearCachedPickupCode, getCachedPickupCode, setCachedPickupCode } from "@/lib/pickupCodeCache";
import { cn } from "@/lib/utils";
import {
  CANCEL_REASONS,
  REVIEW_TAGS,
  STAR_WORDS,
  cancelReason,
  cancelTitle,
  collectDayText,
  dayAndTime,
  designOf,
  itemCount,
  paidLine,
  paymentPlan,
  shopDirections,
  stepOf,
  stepsOf,
  useBuyAgain,
  type BuyerOrder,
} from "./buyerShared";

/* ---------------------------------------------------------------- Small pieces */

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn("pk-card flex flex-col gap-3 p-4", className)}>{children}</section>;
}

function Row({ label, children, strong }: { label: string; children: ReactNode; strong?: boolean }) {
  if (strong) {
    return (
      <div className="flex items-baseline justify-between gap-3 border-t border-line pt-3">
        <span className="text-body font-semibold">{label}</span>
        <span className="pk-price pk-num">{children}</span>
      </div>
    );
  }
  return (
    <div className="flex justify-between gap-3 text-body-sm">
      <span className="text-ink-muted">{label}</span>
      <span className="pk-num text-right font-medium">{children}</span>
    </div>
  );
}

function ItemLine({ item, shopName }: { item: BuyerOrder["items"][number]; shopName?: string }) {
  return (
    <div className="pk-order-items">
      <Picture src={item.photo} alt={item.name} sizes="48px" />
      <div className="min-w-0 flex-1">
        <div className="pk-strip-name">{item.name}</div>
        <Meta
          items={[
            shopName,
            ...(item.variantText ? item.variantText.split(" · ") : []),
            !shopName && item.quantity > 1 ? `${formatMoney(item.unitPrice)} each` : null,
            `× ${item.quantity}`,
          ]}
        />
      </div>
      <span className="pk-price pk-num">{formatMoney(item.unitPrice * item.quantity)}</span>
    </div>
  );
}

function ShopHead({ shop, meta }: { shop: BuyerOrder["shop"]; meta: (string | null)[] }) {
  return (
    <div className="pk-shop-head">
      <Avatar name={shop.name} src={shop.logo} kind="shop" />
      <div className="min-w-0 flex-1">
        <div className="pk-post-name">
          {shop.name}
          {shop.verified && <VerifiedTick />}
        </div>
        <Meta items={meta} />
      </div>
    </div>
  );
}

/** The shop and the three ways to reach it. Missing ones (no pin, phone hidden) are left out. */
function ShopCard({ order, onMessage, messaging, className }: { order: BuyerOrder; onMessage: () => void; messaging: boolean; className?: string }) {
  const directions = shopDirections(order.shop);
  const actions = [
    directions && (
      <Button key="d" size="sm" icon={Icons.directions} href={directions} external>
        Directions
      </Button>
    ),
    order.shop.phone && (
      <Button key="c" size="sm" icon={Icons.call} href={`tel:${order.shop.phone}`} external>
        Call
      </Button>
    ),
    <Button key="m" size="sm" icon={Icons.messages} loading={messaging} onClick={onMessage}>
      Message
    </Button>,
  ].filter(Boolean);
  return (
    <Card className={className}>
      <ShopHead shop={order.shop} meta={[order.shop.address ?? order.shop.marketName, order.shop.hours]} />
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${actions.length}, minmax(0, 1fr))` }}>
        {actions}
      </div>
    </Card>
  );
}

function CodeBox({
  code,
  onEnlarge,
  onRegenerate,
  regenerating,
}: {
  code: string;
  onEnlarge?: () => void;
  onRegenerate?: () => void;
  regenerating?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2.5 rounded-[var(--radius-md)] bg-brand-soft px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-caption font-medium text-ink-brand">Pickup code</span>
          <span className="text-caption text-ink-muted">Show it to the shop</span>
        </div>
        <span className="pk-num text-[32px] font-bold leading-9 tracking-[.12em] text-ink-brand" aria-label={`Pickup code ${code.split("").join(" ")}`}>
          {code}
        </span>
      </div>
      {(onEnlarge || onRegenerate) && (
        <div className="flex flex-wrap gap-2 border-t border-line/60 pt-2">
          {onEnlarge && (
            <Button size="sm" onClick={onEnlarge}>
              Pop up code
            </Button>
          )}
          {onRegenerate && (
            <Button size="sm" variant="ghost" loading={regenerating} onClick={onRegenerate}>
              New code
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function PickupCodeDialog({
  open,
  onOpenChange,
  code,
  shopName,
  orderId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  code: string;
  shopName: string;
  orderId: string;
}) {
  return (
    <SheetOrDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Your pickup code"
      description={`Show this code to ${shopName} to collect Order ${shortOrderId(orderId)}.`}
      footer={
        <Button variant="primary" size="lg" block onClick={() => onOpenChange(false)}>
          Got it
        </Button>
      }
    >
      <div className="flex flex-col items-center gap-2 rounded-[var(--radius-md)] bg-brand-soft px-6 py-6 text-center">
        <span className="text-caption font-medium text-ink-brand">Pickup code</span>
        <span
          className="pk-num text-[44px] font-bold leading-none tracking-[.22em] text-ink-brand"
          aria-label={`Pickup code ${code.split("").join(" ")}`}
        >
          {code}
        </span>
        <span className="mt-1 text-caption text-ink-muted">Keep this private until you pay and collect at the counter.</span>
      </div>
    </SheetOrDialog>
  );
}

function Stars({ value, onPick, size = 44 }: { value: number; onPick: (n: number) => void; size?: number }) {
  return (
    <div className="-ml-2 flex" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n === 1 ? "" : "s"}`}
          className="pk-iconbtn"
          style={{ width: size, height: size }}
          onClick={() => onPick(n)}
        >
          <Icons.rating className={cn("pk-ico-lg", n <= value ? "fill-primary text-primary" : "text-ink-muted")} aria-hidden />
        </button>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- Sheets */

function CancelSheet({ order, open, onOpenChange, onCancelled }: { order: BuyerOrder; open: boolean; onOpenChange: (o: boolean) => void; onCancelled: () => void }) {
  const [reason, setReason] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = designOf(order) === "ready" || designOf(order) === "at_shop";

  const cancel = async () => {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/orders", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: order.id, status: "cancelled", cancellationReason: reason ?? undefined }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      const data = await res?.json().catch(() => null);
      setError(res?.status === 409 ? "This order can't be cancelled any more. Refresh the page to see where it is." : (data?.error ?? "Couldn't cancel. Try again."));
      return;
    }
    onOpenChange(false);
    showToast("Order cancelled");
    onCancelled();
  };

  const buttons = (
    <div className="grid w-full grid-cols-2 gap-2">
      <Button size="lg" onClick={() => onOpenChange(false)}>
        Keep order
      </Button>
      <Button size="lg" variant="danger" loading={busy} onClick={cancel}>
        Cancel order
      </Button>
    </div>
  );

  return (
    <SheetOrDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Cancel this order?"
      description={
        ready
          ? `${order.shop.name} has already set your order aside. They will be told you cancelled. This can't be undone.`
          : `${order.shop.name} will be told. You have nothing to pay. This can't be undone.`
      }
      footer={buttons}
    >
      <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
        <legend className="pk-label mb-1">
          Why are you cancelling? <span className="pk-opt">(optional)</span>
        </legend>
        {CANCEL_REASONS.map((r) => (
          <Radio key={r} name="cancel-reason" label={r} checked={reason === r} onChange={() => setReason(r)} className="min-h-11" />
        ))}
      </fieldset>
      {error && (
        <Banner tone="danger" className="mt-2">
          {error}
        </Banner>
      )}
    </SheetOrDialog>
  );
}

function ReviewSheet({
  order,
  open,
  onOpenChange,
  initial,
  onPosted,
}: {
  order: BuyerOrder;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial: number;
  onPosted: (review: NonNullable<BuyerOrder["review"]>) => void;
}) {
  const [rating, setRating] = useState(initial);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seen, setSeen] = useState(initial);
  // A star tapped on the page opens the sheet with that many stars.
  if (initial !== seen) {
    setSeen(initial);
    setRating(initial);
  }

  const post = async () => {
    if (!rating) {
      setError("Choose how many stars.");
      return;
    }
    setBusy(true);
    setError(null);
    const res = await fetch("/api/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId: order.id, productId: order.items[0]?.productId, rating, tags, comment: comment.trim() || undefined }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      const data = await res?.json().catch(() => null);
      setError(data?.error ?? "Couldn't post your review. Try again.");
      return;
    }
    onOpenChange(false);
    showToast("Review posted. Thank you.");
    onPosted({ rating, comment: comment.trim(), tags });
  };

  return (
    <SheetOrDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Rate ${order.shop.name}`}
      footer={
        <Button variant="primary" size="lg" block loading={busy} onClick={post}>
          Post review
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <Stars value={rating} onPick={setRating} size={48} />
          <span className="pk-meta min-h-[18px]">
            <span>{STAR_WORDS[rating]}</span>
          </span>
        </div>
        <div className="flex flex-col gap-2">
          <span className="pk-label">What went well?</span>
          <div className="flex flex-wrap gap-2">
            {REVIEW_TAGS.map((t) => (
              <Chip
                key={t.key}
                className="pk-chip-outline"
                selected={tags.includes(t.key)}
                onClick={() => setTags((list) => (list.includes(t.key) ? list.filter((k) => k !== t.key) : [...list, t.key]))}
              >
                {t.label}
              </Chip>
            ))}
          </div>
        </div>
        <TextArea
          label="Your review"
          optional
          placeholder="What should other buyers know?"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          help="Your name and review show on the shop’s page."
        />
        {error && <Banner tone="danger">{error}</Banner>}
      </div>
    </SheetOrDialog>
  );
}

/* ---------------------------------------------------------------- Page sections */

function itemsWord(order: BuyerOrder) {
  return order.items.length === 1 ? order.items[0].name : "order";
}

function StatusCard({
  order,
  onArrived,
  onRegenerateCode,
  onEnlargeCode,
  arriving,
}: {
  order: BuyerOrder;
  onArrived: () => void;
  onRegenerateCode: () => void;
  onEnlargeCode: () => void;
  arriving: boolean;
}) {
  const status = designOf(order);
  const collectBy = order.collectBy ? `Collect by ${collectDayText(order.collectBy)}` : null;
  let title: string;
  let text: ReactNode = null;
  if (status === "awaiting") {
    title = `Sent to ${order.shop.name}`;
    text = (
      <>
        They usually confirm within 1 hour. We’ll tell you in a notification.
        {order.confirmBy && ` If they haven’t by ${formatTime(order.confirmBy)}, we cancel it and you pay nothing.`}
      </>
    );
  } else if (status === "confirmed") {
    title = `${order.shop.name} confirmed your order`;
    text = "They’re setting it aside. We’ll tell you when it’s ready.";
  } else if (status === "at_shop") {
    title = `You’re at ${order.shop.name}`;
    text = "Show them your pickup code. They hand over your order and you pay.";
  } else if (status === "on_the_way") {
    title = "Your order is on the way";
  } else {
    title = `Your ${order.items.length === 1 ? itemsWord(order).toLowerCase() : "order"} is ready at ${order.shop.name}`;
  }
  return (
    <Card className="gap-3.5">
      <div className="flex items-center justify-between gap-2">
        <OrderStatusPill status={status} />
        <Meta items={[status === "awaiting" ? dayAndTime(order.createdAt) : collectBy]} />
      </div>
      <h2 className="m-0 text-title font-semibold">{title}</h2>
      {text && <p className="m-0 text-body text-ink-muted">{text}</p>}
      {status === "at_shop" && order.pickupCode ? (
        <CodeBox
          code={order.pickupCode}
          onEnlarge={onEnlargeCode}
          onRegenerate={onRegenerateCode}
          regenerating={arriving}
        />
      ) : status === "at_shop" ? (
        <div className="flex flex-col gap-2.5 rounded-[var(--radius-md)] bg-brand-soft px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-caption font-medium text-ink-brand">Pickup code</span>
              <span className="text-caption text-ink-muted">Request a fresh 4-digit code to show the shop</span>
            </div>
          </div>
          <Button variant="primary" size="sm" loading={arriving} onClick={onRegenerateCode}>
            Get pickup code
          </Button>
        </div>
      ) : null}
      <OrderTracker steps={stepsOf(order)} current={stepOf(order)} />
      {status === "ready" && order.method === "pickup" && (
        <Button icon={Icons.walkIn} loading={arriving} onClick={onArrived}>
          I’m at the shop
        </Button>
      )}
    </Card>
  );
}

function ItemsCard({ order }: { order: BuyerOrder }) {
  const status = designOf(order);
  return (
    <Card>
      <h2 className="m-0 text-title-sm font-semibold">Items</h2>
      {order.items.map((item, i) => (
        <ItemLine key={`${item.productId}-${i}`} item={item} />
      ))}
      <div className="flex flex-col gap-3 border-t border-line pt-3">
        {status === "awaiting" ? (
          <>
            {order.collectBy && <Row label="Collect by">{collectDayText(order.collectBy)}</Row>}
            <Row label="Payment">{paymentPlan(order)}</Row>
          </>
        ) : (
          <>
            <Row label={`Items (${itemCount(order)})`}>{formatMoney(order.total)}</Row>
            <Row label="Delivery">{order.method === "pickup" ? "Collect at the shop" : "Delivery"}</Row>
          </>
        )}
        <Row label="Pay when you collect" strong>
          {formatMoney(order.total)}
        </Row>
        {status !== "awaiting" && (
          <div className="flex flex-col gap-0.5">
            <span className="text-caption text-ink-muted">{order.payment === "cash" ? "Cash or mobile money" : "Mobile money or cash"}</span>
            <span className="mt-1.5 flex flex-wrap gap-1">
              <LogoSlot name="Airtel Money" size="sm" />
              <LogoSlot name="MTN MoMo" size="sm" />
              <LogoSlot name="Zamtel Kwacha" size="sm" />
            </span>
          </div>
        )}
        {order.note && <Row label="Your note">{order.note}</Row>}
      </div>
    </Card>
  );
}

function HistoryCard({ order }: { order: BuyerOrder }) {
  const status = designOf(order);
  const steps = [
    { label: "Order placed", time: formatDateTime(order.createdAt) },
    { label: `${order.shop.name} confirmed`, time: order.confirmedAt ? formatDateTime(order.confirmedAt) : undefined },
    { label: "Ready for pickup", time: order.readyAt ? formatDateTime(order.readyAt) : undefined },
    ...(status === "at_shop" ? [{ label: "You arrived at the shop" }] : []),
    { label: `You collect and pay ${formatMoney(order.total)}` },
  ];
  const current = status === "confirmed" ? 1 : status === "ready" ? 2 : status === "at_shop" ? 3 : 0;
  return (
    <Card>
      <h2 className="m-0 text-title-sm font-semibold">History</h2>
      <OrderTimeline steps={steps} current={current} />
    </Card>
  );
}

function ReviewCard({ order, onRate }: { order: BuyerOrder; onRate: (stars: number) => void }) {
  if (order.review) {
    const tags = REVIEW_TAGS.filter((t) => order.review?.tags.includes(t.key)).map((t) => t.label);
    return (
      <Card className="gap-2.5">
        <h2 className="m-0 text-title-sm font-semibold">Your review</h2>
        <div className="flex gap-0.5" aria-label={`${order.review.rating} out of 5 stars`}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Icons.rating key={n} className={cn("pk-ico", n <= (order.review?.rating ?? 0) ? "fill-primary text-primary" : "text-ink-muted")} aria-hidden />
          ))}
        </div>
        {tags.length > 0 && <Meta items={tags} />}
        {order.review.comment && <p className="m-0 text-body">{order.review.comment}</p>}
      </Card>
    );
  }
  return (
    <Card className="gap-2.5">
      <h2 className="m-0 text-title-sm font-semibold">How was {order.shop.name}?</h2>
      <Stars value={0} onPick={onRate} />
      <p className="m-0 text-body-sm text-ink-muted">Your review helps other buyers and the shop.</p>
      <Button block onClick={() => onRate(0)}>
        Write a review
      </Button>
    </Card>
  );
}

function SimilarProducts({ order }: { order: BuyerOrder }) {
  const query = order.items[0]?.name ?? "";
  const [products, setProducts] = useState<DiscoverProduct[] | null>(null);
  useEffect(() => {
    if (!query) return;
    let active = true;
    fetch(`/api/discover/products?q=${encodeURIComponent(query)}&limit=12`)
      .then((r) => (r.ok ? r.json() : { products: [] }))
      .then((data: { products: DiscoverProduct[] }) => active && setProducts(data.products.filter((p) => p.shopId !== order.shop.id).slice(0, 4)))
      .catch(() => active && setProducts([]));
    return () => {
      active = false;
    };
  }, [query, order.shop.id]);
  if (!products?.length) return null;
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-title-sm font-semibold">Similar from other shops</h2>
        <Button size="sm" variant="ghost" href={`/search?q=${encodeURIComponent(query)}`}>
          See all
        </Button>
      </div>
      <DiscoverProductGrid products={products} className="lg:grid-cols-2" />
    </section>
  );
}

/* ---------------------------------------------------------------- The page */

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-3 px-4 pt-3 lg:px-0" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-56 rounded-[var(--radius-lg)]" />
      <Skeleton className="h-28 rounded-[var(--radius-lg)]" />
      <Skeleton className="h-48 rounded-[var(--radius-lg)]" />
    </div>
  );
}

/**
 * One order (/customer/orders/<id>): where it is, the pickup code when it's
 * ready, the shop, what's in it, and what the buyer can do now.
 */
export function OrderView({ orderId }: { orderId: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [order, setOrder] = useKept<BuyerOrder | null | undefined>(`order:${orderId}`, undefined);
  const [missing, setMissing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(params.get("review") === "1");
  const [stars, setStars] = useState(0);
  const [arriving, setArriving] = useState(false);
  const [codeDialogOpen, setCodeDialogOpen] = useState(false);
  const { message, messaging } = useMessageShop();
  const buyAgain = useBuyAgain();

  useEffect(() => {
    let active = true;
    const load = () =>
      fetch(`/api/customer/orders/${orderId}`, { cache: "no-store" })
        .then(async (r) => {
          if (r.status === 404) {
            if (active) setMissing(true);
            return;
          }
          if (!r.ok) throw new Error();
          const data: { order: BuyerOrder } = await r.json();
          if (data.order.status !== "arrived") {
            clearCachedPickupCode(orderId);
          }
          if (active) setOrder((current) => ({
            ...data.order,
            pickupCode: data.order.status === "arrived"
              ? current?.pickupCode ?? data.order.pickupCode ?? getCachedPickupCode(orderId)
              : null,
          }));
        })
        .catch(() => active && setOrder((old) => old ?? null));
    void load();
    const onStatusChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ orderId?: string }>).detail;
      if (detail?.orderId === orderId) void load();
    };
    window.addEventListener("order-status-changed", onStatusChanged);
    return () => {
      active = false;
      window.removeEventListener("order-status-changed", onStatusChanged);
    };
  }, [orderId, attempt, setOrder]);

  const reload = () => setAttempt((n) => n + 1);
  const title = `Order ${shortOrderId(orderId)}`;
  const status = order ? designOf(order) : null;
  const cancellable = status === "awaiting" || status === "confirmed" || status === "ready" || status === "at_shop";
  const reportHref = `/customer/orders/${orderId}/report`;
  const messageShop = () => order && message({ name: order.shop.name, ownerId: order.shop.ownerId }, `/customer/orders/${orderId}`, { orderId: order.id });

  const requestPickupCode = async (regenerate = false) => {
    setArriving(true);
    const res = await fetch("/api/orders", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: orderId, status: "arrived", ...(regenerate ? { regeneratePickupCode: true } : {}) }),
    }).catch((error) => {
      console.error("arrived network error:", error);
      return null;
    });
    setArriving(false);
    if (!res) {
      showToast("Couldn't tell the shop. Check your connection and try again.");
      return;
    }
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      console.error("arrived failed:", res.status, data);
      showToast(data?.error ? `${data.error}` : "Couldn't tell the shop. Try again.");
      return;
    }
    const data = await res.json().catch(() => null) as { order?: { pickupCode?: unknown } } | null;
    const pickupCode = typeof data?.order?.pickupCode === "string" && /^\d{4}$/.test(data.order.pickupCode)
      ? data.order.pickupCode
      : null;
    if (pickupCode) {
      setCachedPickupCode(orderId, pickupCode);
    }
    setOrder((current) => current ? { ...current, status: "arrived", pickupCode: pickupCode ?? current.pickupCode } : current);
    if (pickupCode) {
      setCodeDialogOpen(true);
      showToast(regenerate ? `New pickup code: ${pickupCode}` : `Your pickup code is ${pickupCode}`);
    } else {
      showToast(`${order?.shop.name ?? "The shop"} knows you're here`);
      reload();
    }
  };

  const arrived = () => requestPickupCode(false);
  const regenerateCode = () => requestPickupCode(true);

  const copyNumber = async () => {
    try {
      await navigator.clipboard.writeText(shortOrderId(orderId));
      showToast("Order number copied");
    } catch {
      showToast(`Your order number is ${shortOrderId(orderId)}`);
    }
  };

  const rate = (n: number) => {
    setStars(n);
    setReviewOpen(true);
  };

  const menu = order && (
    <Menu
      trigger={<IconButton icon={Icons.more} label="More" />}
      items={[
        ...(order.report ? [] : [{ label: "Report a problem", icon: Icons.report, onSelect: () => router.push(reportHref) }]),
        { label: "Copy order number", icon: Icons.open, onSelect: copyNumber },
        ...(status === "collected" ? [{ label: "Get receipt", icon: Icons.salesBook, onSelect: () => router.push(`/customer/orders/${orderId}/receipt`) }] : []),
        ...(cancellable ? [{ label: "Cancel order", icon: Icons.close, danger: true, onSelect: () => setCancelOpen(true) }] : []),
      ]}
    />
  );

  const reportedBanner = order?.report && (
    <Banner tone="info" title={`You reported a problem on ${formatDate(order.report.createdAt)}`}>
      We reply within 1 working day.
    </Banner>
  );

  const helpCard = order && (
    <Card>
      <h2 className="m-0 text-title-sm font-semibold">Need help?</h2>
      <p className="m-0 text-body-sm text-ink-muted">Message the shop first. If that doesn’t sort it, tell us.</p>
      <div className="flex flex-wrap gap-2">
        {!order.report && (
          <Button size="sm" icon={Icons.report} href={reportHref}>
            Report a problem
          </Button>
        )}
        {cancellable && (
          <Button size="sm" variant="danger-quiet" onClick={() => setCancelOpen(true)}>
            Cancel order
          </Button>
        )}
      </div>
    </Card>
  );

  /** Phones: the two quiet actions at the end of the page. */
  const phoneActions = order && (!order.report || cancellable) && (
    <div className="flex flex-col gap-2 min-[360px]:flex-row lg:hidden">
      {!order.report && (
        <Button variant="ghost" icon={Icons.report} href={reportHref} className="min-w-0 flex-1">
          Report a problem
        </Button>
      )}
      {cancellable && (
        <Button variant="danger-quiet" className="min-w-0 flex-1" onClick={() => setCancelOpen(true)}>
          Cancel order
        </Button>
      )}
    </div>
  );

  let main: ReactNode = null;
  let aside: ReactNode = null;
  if (order && status === "cancelled") {
    main = (
      <>
        <Banner tone="danger" title={cancelTitle(order)}>
          {order.cancelledBy === "shop" && order.cancellationReason ? `${order.cancellationReason}. ` : ""}You have nothing to pay.
        </Banner>
        {reportedBanner}
        <Card>
          {order.items.map((item, i) => (
            <ItemLine key={`${item.productId}-${i}`} item={item} shopName={order.shop.name} />
          ))}
          <div className="flex flex-col gap-1 border-t border-line pt-3">
            <Row label="Ordered">{formatDateTime(order.createdAt)}</Row>
            {order.cancelledAt && <Row label="Cancelled">{formatDateTime(order.cancelledAt)}</Row>}
            <Row label="Reason">{cancelReason(order)}</Row>
          </div>
        </Card>
        <SimilarProducts order={order} />
      </>
    );
    aside = (
      <>
        <ShopCard order={order} onMessage={messageShop} messaging={messaging} />
        {helpCard}
      </>
    );
  } else if (order && (status === "collected" || status === "delivered")) {
    main = (
      <>
        <Banner tone="success" title={order.collectedAt ? `Collected on ${formatDate(order.collectedAt)}` : "Collected"}>
          Thank you for buying local.
        </Banner>
        {reportedBanner}
        <ReviewCard order={order} onRate={rate} />
        <Card>
          <ShopHead shop={order.shop} meta={[order.shop.marketName, order.shop.category]} />
          {order.items.map((item, i) => (
            <ItemLine key={`${item.productId}-${i}`} item={item} />
          ))}
          <div className="flex flex-col gap-3 border-t border-line pt-3">
            <Row label="Paid">{paidLine(order)}</Row>
            <Row label="Order">{shortOrderId(order.id)}</Row>
            <Row label="Total paid" strong>
              {formatMoney(order.total)}
            </Row>
          </div>
        </Card>
        <div className="flex gap-2">
          <Button icon={Icons.salesBook} href={`/customer/orders/${order.id}/receipt`} className="flex-1">
            Get receipt
          </Button>
          <Button variant="primary" icon={Icons.cart} className="flex-1" onClick={() => buyAgain(order)}>
            Buy again
          </Button>
        </div>
        {!order.report && (
          <Button variant="ghost" icon={Icons.report} href={reportHref} className="self-center lg:hidden">
            Report a problem
          </Button>
        )}
      </>
    );
    aside = (
      <>
        <ShopCard order={order} onMessage={messageShop} messaging={messaging} />
        {helpCard}
      </>
    );
  } else if (order) {
    main = (
      <>
        {reportedBanner}
        <StatusCard
          order={order}
          onArrived={arrived}
          onRegenerateCode={regenerateCode}
          onEnlargeCode={() => setCodeDialogOpen(true)}
          arriving={arriving}
        />
        <ShopCard order={order} onMessage={messageShop} messaging={messaging} className="lg:hidden" />
        <ItemsCard order={order} />
        {status !== "awaiting" && <HistoryCard order={order} />}
        {phoneActions}
      </>
    );
    aside = (
      <>
        <ShopCard order={order} onMessage={messageShop} messaging={messaging} />
        {helpCard}
      </>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar title={title} backHref="/customer/orders" actions={menu} />
      <DesktopBar />
      <div className="mx-auto w-full max-w-[1040px] flex-1 pb-8 pt-3 lg:px-6 lg:pt-6">
        <div className="mb-4 hidden flex-col items-start gap-4 lg:flex">
          <Button size="sm" variant="ghost" icon={Icons.back} href="/customer/orders" className="-ml-3">
            All orders
          </Button>
          <div className="flex flex-col gap-1">
            <h1 className="m-0 text-headline font-bold">{title}</h1>
            {order && <span className="text-body-sm text-ink-muted">Placed {formatDateTime(order.createdAt)}</span>}
          </div>
        </div>

        {missing ? (
          <div className="px-4 lg:px-0">
            <Banner tone="warning" title="We couldn't find this order" actions={<Button size="sm" href="/customer/orders">See my orders</Button>}>
              It may belong to another account.
            </Banner>
          </div>
        ) : order === null ? (
          <div className="px-4 lg:px-0">
            <Banner tone="danger" title="We couldn't load this order" actions={<Button size="sm" onClick={reload}>Try again</Button>}>
              Check your connection and try again.
            </Banner>
          </div>
        ) : order === undefined ? (
          <PageSkeleton />
        ) : (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="flex min-w-0 flex-col gap-3 px-4 lg:gap-4 lg:px-0">{main}</div>
            <aside className="sticky top-[88px] hidden flex-col gap-4 lg:flex">{aside}</aside>
          </div>
        )}
      </div>

      {order && cancellable && <CancelSheet order={order} open={cancelOpen} onOpenChange={setCancelOpen} onCancelled={reload} />}
      {order && status === "at_shop" && order.pickupCode && (
        <PickupCodeDialog
          open={codeDialogOpen}
          onOpenChange={setCodeDialogOpen}
          code={order.pickupCode}
          shopName={order.shop.name}
          orderId={order.id}
        />
      )}
      {order && (status === "collected" || status === "delivered") && !order.review && (
        <ReviewSheet
          order={order}
          open={reviewOpen}
          onOpenChange={setReviewOpen}
          initial={stars}
          onPosted={(review) => setOrder({ ...order, review })}
        />
      )}
    </div>
  );
}

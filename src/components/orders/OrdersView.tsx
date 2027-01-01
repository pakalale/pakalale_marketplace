"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useKept } from "@/lib/pageMemory";
import { CartButton } from "@/components/app/TopActions";
import { DesktopBar, useMessageShop } from "@/components/discover/shared";
import { Icons } from "@/components/icons";
import { Banner, Button, EmptyState, Meta, OrderStatusPill, OrderTrackerCompact, Picture, Skeleton, Tabs } from "@/components/pk";
import { formatMoney, shortOrderId } from "@/lib/format";
import { hourStartsLater, timeAndDay } from "@/lib/replyLimit";
import { clearCachedPickupCode, getCachedPickupCode } from "@/lib/pickupCodeCache";
import {
  cancelReason,
  designOf,
  isPast,
  itemSummary,
  listDate,
  shopDirections,
  stepOf,
  stepsOf,
  useBuyAgain,
  type BuyerOrder,
} from "./buyerShared";

type Tab = "active" | "past";

/** One order, collapsed: status, where it is, what's in it, and the one thing to do next. */
function OrderRow({ order, onMessage, messaging }: { order: BuyerOrder; onMessage: (o: BuyerOrder) => void; messaging: boolean }) {
  const router = useRouter();
  const buyAgain = useBuyAgain();
  const status = designOf(order);
  const past = isPast(order);
  const { name, meta } = itemSummary(order);
  const href = `/customer/orders/${order.id}`;
  const directions = shopDirections(order.shop);
  const opens = hourStartsLater(order.confirmBy);

  let foot;
  if (status === "ready" || status === "at_shop") {
    foot = (
      <>
        <span className="pk-meta">
          {order.pickupCode ? (
            <span>
              Pickup code <b className="text-ink pk-num">{order.pickupCode}</b>
            </span>
          ) : (
            <span>{status === "at_shop" ? "Tap to get pickup code" : "Ready at the shop"}</span>
          )}
        </span>
        {directions ? (
          <Button size="sm" icon={Icons.directions} href={directions} external>
            Directions
          </Button>
        ) : (
          <Button size="sm" icon={Icons.messages} loading={messaging} onClick={() => onMessage(order)}>
            Message
          </Button>
        )}
      </>
    );
  } else if (status === "collected" || status === "delivered") {
    foot = (
      <>
        {order.review ? (
          <span className="pk-meta">
            <span>You rated it {order.review.rating}/5</span>
          </span>
        ) : (
          <Button size="sm" variant="primary" icon={Icons.rating} onClick={() => router.push(`${href}?review=1`)}>
            Rate
          </Button>
        )}
        <Button size="sm" icon={Icons.cart} onClick={() => buyAgain(order)}>
          Buy again
        </Button>
      </>
    );
  } else if (status === "cancelled") {
    const first = order.items[0]?.name ?? "";
    foot = (
      <>
        <span className="pk-meta min-w-0">
          <span className="truncate">{cancelReason(order)}</span>
        </span>
        <Button size="sm" icon={Icons.search} href={`/search?q=${encodeURIComponent(first)}`}>
          Find similar
        </Button>
      </>
    );
  } else {
    foot = (
      <>
        <span className="pk-meta">
          <span>{status === "awaiting" ? (opens ? `Opens at ${timeAndDay(opens)}, then confirms` : "Usually confirms within 1 hour") : "We’ll tell you when it’s ready"}</span>
        </span>
        <Button size="sm" icon={Icons.messages} loading={messaging} onClick={() => onMessage(order)}>
          Message
        </Button>
      </>
    );
  }

  return (
    <article className="pk-order">
      <Link href={href} className="flex flex-col gap-3 text-inherit no-underline">
        <div className="pk-order-top">
          <div>
            <div className="pk-order-id">Order {shortOrderId(order.id)}</div>
            <Meta items={[listDate(order.createdAt), status === "collected" ? "Collected" : order.method === "pickup" ? "Pickup" : "Delivery"]} />
          </div>
          <OrderStatusPill status={status} />
        </div>
        {!past && <OrderTrackerCompact steps={stepsOf(order)} current={stepOf(order)} />}
        <div className="pk-order-items">
          <Picture src={order.items[0]?.photo} alt={order.items[0]?.name ?? "Product"} sizes="48px" />
          <div className="min-w-0 flex-1">
            <div className="pk-strip-name">{name}</div>
            <Meta items={meta} />
          </div>
          <span className="pk-price pk-num">{formatMoney(order.total)}</span>
        </div>
      </Link>
      <div className="pk-order-foot">{foot}</div>
    </article>
  );
}

function hydrateOrders(list: BuyerOrder[]): BuyerOrder[] {
  return list.map((o) => {
    if (o.status !== "arrived") {
      clearCachedPickupCode(o.id);
      return o;
    }
    return { ...o, pickupCode: o.pickupCode ?? getCachedPickupCode(o.id) };
  });
}

function ListSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4" aria-busy="true" aria-label="Loading">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-[196px] rounded-[var(--radius-lg)]" />
      ))}
    </div>
  );
}

/**
 * My orders (/customer/orders): Active and Past tabs on phones, both lists
 * one above the other from 1024px.
 */
export function OrdersView() {
  const params = useSearchParams();
  const router = useRouter();
  const [orders, setOrders] = useKept<BuyerOrder[] | null | undefined>("orders", undefined);
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState<Tab>(params.get("tab") === "past" ? "past" : "active");
  const { message, messaging } = useMessageShop();
  const [messagingId, setMessagingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/customer/orders", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((data: { orders: BuyerOrder[] }) => active && setOrders(hydrateOrders(data.orders)))
      .catch(() => active && setOrders((old) => old ?? null));
    return () => {
      active = false;
    };
  }, [attempt, setOrders]);
  useEffect(() => {
    let active = true;
    const onStatusChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ orderId?: string }>).detail;
      if (detail?.orderId) {
        void fetch("/api/customer/orders", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
          .then((data: { orders: BuyerOrder[] }) => active && setOrders(hydrateOrders(data.orders)));
      }
    };
    window.addEventListener("order-status-changed", onStatusChanged);
    return () => {
      active = false;
      window.removeEventListener("order-status-changed", onStatusChanged);
    };
  }, [setOrders]);

  const activeOrders = orders?.filter((o) => !isPast(o)) ?? [];
  const pastOrders = orders?.filter(isPast) ?? [];

  const switchTab = (next: Tab) => {
    setTab(next);
    router.replace(next === "past" ? "/customer/orders?tab=past" : "/customer/orders", { scroll: false });
  };
  const messageShop = (o: BuyerOrder) => {
    setMessagingId(o.id);
    void message({ name: o.shop.name, ownerId: o.shop.ownerId }, `/customer/orders/${o.id}`, { orderId: o.id });
  };
  const row = (o: BuyerOrder) => <OrderRow key={o.id} order={o} onMessage={messageShop} messaging={messaging && messagingId === o.id} />;
  const grid = "grid grid-cols-1 items-start gap-3 lg:grid-cols-2 lg:gap-4";

  const empty = (
    <EmptyState icon={Icons.ordersCustomer} title="No orders yet" action={<Button variant="primary" href="/markets">Browse markets</Button>} className="pt-16 lg:pt-24">
      When you order from a shop, you can follow it here until you collect.
    </EmptyState>
  );
  const nothingIn = (which: Tab) => (
    <EmptyState icon={Icons.ordersCustomer} title={which === "active" ? "Nothing on the way" : "No past orders yet"} className="pt-16">
      {which === "active" ? "Orders you're waiting to collect show here." : "Collected and cancelled orders show here."}
    </EmptyState>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="pk-topbar pk-shell-mobile-only pl-4">
        <h1 className="pk-topbar-title m-0">Orders</h1>
        <CartButton />
      </header>
      <DesktopBar />
      <div className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col gap-3 pb-8 pt-0 lg:gap-4 lg:px-6 lg:pt-6">
        <h1 className="m-0 hidden text-headline font-bold lg:block">Orders</h1>

        {orders === null ? (
          <div className="px-4 pt-3 lg:px-0">
            <Banner
              tone="danger"
              title="We couldn't load your orders"
              actions={
                <Button size="sm" onClick={() => setAttempt((n) => n + 1)}>
                  Try again
                </Button>
              }
            >
              Check your connection and try again.
            </Banner>
          </div>
        ) : (
          <>
            {/* Phones: one list at a time. */}
            <div className="flex flex-col gap-3 lg:hidden">
              <Tabs
                label="Orders"
                className="px-4"
                value={tab}
                onChange={switchTab}
                options={[
                  { value: "active", label: orders ? `Active (${activeOrders.length})` : "Active" },
                  { value: "past", label: orders ? `Past (${pastOrders.length})` : "Past" },
                ]}
              />
              <div className="px-4" role="tabpanel">
                {orders === undefined ? (
                  <ListSkeleton />
                ) : orders.length === 0 ? (
                  empty
                ) : (tab === "active" ? activeOrders : pastOrders).length === 0 ? (
                  nothingIn(tab)
                ) : (
                  <div className={grid}>{(tab === "active" ? activeOrders : pastOrders).map(row)}</div>
                )}
              </div>
            </div>

            {/* Desktop: both lists. */}
            <div className="hidden flex-col gap-4 lg:flex">
              {orders === undefined ? (
                <ListSkeleton />
              ) : orders.length === 0 ? (
                empty
              ) : (
                <>
                  {activeOrders.length > 0 && (
                    <section className="flex flex-col gap-3">
                      <h2 className="m-0 text-title-sm font-semibold">Active ({activeOrders.length})</h2>
                      <div className={grid}>{activeOrders.map(row)}</div>
                    </section>
                  )}
                  {pastOrders.length > 0 && (
                    <section className="flex flex-col gap-3">
                      <h2 className="m-0 text-title-sm font-semibold">Past ({pastOrders.length})</h2>
                      <div className={grid}>{pastOrders.map(row)}</div>
                    </section>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

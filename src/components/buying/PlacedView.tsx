"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useKept } from "@/lib/pageMemory";
import { hourStartsLater, timeAndDay } from "@/lib/replyLimit";
import { DesktopBar } from "@/components/discover/shared";
import { Icons } from "@/components/icons";
import { Banner, Button, IconButton, OrderStatusPill, OrderTimeline, Skeleton, toDesignStatus } from "@/components/pk";
import { calendarDaysBetween, formatDate, formatMoney, formatTime, plural, shortOrderId } from "@/lib/format";

interface PlacedOrder {
  id: string;
  status: string;
  deliveryMethod: string;
  total: number;
  createdAt: string;
  confirmBy: string | null;
  collectBy: string | null;
  shopId: { name: string };
  items: { quantity: number }[];
}

/** "Today, 10:24", or "Thu 12 Dec, 10:24". */
function dayAndTime(value: string) {
  return `${calendarDaysBetween(value, new Date()) === 0 ? "Today" : formatDate(value)}, ${formatTime(value)}`;
}

/** "Today", "Tomorrow", "Sat 14 Dec" for a YYYY-MM-DD day. */
function collectDayText(date: string) {
  const noon = `${date}T12:00:00Z`;
  const days = calendarDaysBetween(new Date(), noon);
  return days === 0 ? "Today" : days === 1 ? "Tomorrow" : formatDate(noon);
}

/**
 * After checkout (/customer/checkout/placed?orders=…): the orders that were
 * sent, nothing paid yet, and what happens next.
 */
export function PlacedView() {
  const router = useRouter();
  const ids = (useSearchParams().get("orders") ?? "").split(",").filter(Boolean).slice(0, 20).join(",");
  const [result, setResult] = useKept<{ ids: string; orders: PlacedOrder[] | null } | null>(`placed:${ids}`, null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!ids) return;
    let active = true;
    fetch(`/api/orders?ids=${ids}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((data: { orders: PlacedOrder[] }) => active && setResult({ ids, orders: data.orders.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)) }))
      .catch(() => active && setResult((old) => (old?.orders ? old : { ids, orders: null })));
    return () => {
      active = false;
    };
  }, [ids, attempt, setResult]);

  const orders = result?.ids === ids ? result.orders : undefined;
  const count = orders?.length ?? 0;
  const first = orders?.[0];
  const collectBy = orders?.find((o) => o.collectBy)?.collectBy ?? null;
  const opens = orders?.map((o) => hourStartsLater(o.confirmBy)).find(Boolean) ?? null;

  const close = (
    <header className="pk-topbar pk-shell-mobile-only">
      <IconButton icon={Icons.close} label="Close" onClick={() => router.replace("/customer")} />
    </header>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      {close}
      <DesktopBar />
      <div className="mx-auto flex w-full max-w-[544px] flex-1 flex-col gap-3 px-4 pb-8 pt-6 lg:pt-14">
        {!ids || orders === null ? (
          <Banner
            tone="danger"
            title={ids ? "We couldn't load your orders" : "No orders to show"}
            actions={
              ids ? (
                <Button size="sm" onClick={() => setAttempt((n) => n + 1)}>
                  Try again
                </Button>
              ) : (
                <Button size="sm" href="/customer/orders">
                  See my orders
                </Button>
              )
            }
          >
            {ids ? "Your orders were sent. You can also find them in My orders." : "Your orders are in My orders."}
          </Banner>
        ) : !orders ? (
          <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading">
            <Skeleton className="mx-auto size-14 rounded-full" />
            <Skeleton className="mx-auto h-7 w-64" />
            <Skeleton className="h-24 rounded-[var(--radius-lg)]" />
            <Skeleton className="h-56 rounded-[var(--radius-lg)]" />
          </div>
        ) : (
          <>
            <div className="mb-1 flex flex-col items-center gap-2 text-center">
              <span className="flex size-14 items-center justify-center rounded-full bg-success-soft text-success">
                <Icons.success className="pk-ico-lg" aria-hidden />
              </span>
              <h1 className="m-0 mt-2 text-title font-semibold">{count > 1 ? `Orders sent to ${count} shops` : `Order sent to ${first?.shopId.name ?? "the shop"}`}</h1>
              <p className="m-0 max-w-[340px] text-body text-ink-muted">
                Nothing to pay yet. You pay {count > 1 ? "each shop" : "the shop"} when you collect.
              </p>
            </div>

            {orders.map((o) => (
              <Link key={o.id} href={`/customer/orders/${o.id}`} className="pk-card pk-card-pad flex flex-col gap-3 text-ink no-underline hover:border-line-strong">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="m-0 text-body font-semibold">Order {shortOrderId(o.id)}</p>
                    <p className="m-0 truncate text-caption text-ink-muted">
                      {o.shopId.name} · {plural(o.items.reduce((n, i) => n + i.quantity, 0), "item")}
                    </p>
                  </div>
                  <OrderStatusPill status={toDesignStatus(o.status, o.deliveryMethod)} />
                </div>
                <div className="flex items-center justify-between gap-3 text-body-sm">
                  <span className="text-ink-muted">Pay at pickup</span>
                  <span className="font-semibold">{formatMoney(o.total)}</span>
                </div>
              </Link>
            ))}

            <section className="pk-card pk-card-pad flex flex-col gap-4">
              <h2 className="m-0 text-title-sm font-semibold">What happens next</h2>
              <OrderTimeline
                current={1}
                steps={[
                  { label: count > 1 ? "Orders sent" : "Order sent", time: first ? dayAndTime(first.createdAt) : undefined },
                  { label: count > 1 ? "Each shop confirms" : "The shop confirms", time: opens ? (count > 1 ? "Closed shops confirm after they open" : `After they open at ${timeAndDay(opens)}`) : "Usually within 1 hour" },
                  { label: "We tell you it’s ready", time: "In a notification" },
                  { label: "You collect and pay", time: collectBy ? collectDayText(collectBy) : undefined },
                ]}
              />
            </section>

            <Button variant="primary" size="lg" block href="/customer/orders" className="mt-1">
              See my orders
            </Button>
            <Button size="lg" block href="/customer">
              Keep shopping
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

"use client";

import { Clock3 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useKept } from "@/lib/pageMemory";
import { Icons } from "@/components/icons";
import {
  Avatar,
  Banner,
  Button,
  Chip,
  ChipRow,
  EmptyState,
  ListRowSkeleton,
  SearchField,
  ShellColumns,
  Skeleton,
  StatusPill,
  Tabs,
} from "@/components/pk";
import { formatMoney, formatNumber, shortOrderId } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { DeclineSheet, useOrderSteps } from "./OrderActions";
import { ShopDesktopBar } from "./ShopHome";
import { footLine, groupOf, itemsLine, pillOf, whenPlaced, type OrderGroup, type ShopOrder } from "./shopOrderShared";
import { useOwnShop } from "./useOwnShop";

type PhoneTab = "open" | "completed" | "cancelled";
type DeskFilter = "all" | OrderGroup;

const REFRESH_MS = 30_000;

export function ShopOrders() {
  const params = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const shop = useOwnShop(user?.id);
  const [orders, setOrders] = useKept<ShopOrder[] | null>("shop-orders", null);
  const [replyMinutes, setReplyMinutes] = useKept("shop-orders:reply", 60);
  const [state, setState] = useState<"loading" | "ready" | "error" | "none">(orders ? "ready" : "loading");
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useKept<PhoneTab>("shop-orders:tab", "open");
  const [filter, setFilter] = useState<DeskFilter>("all");
  const [query, setQuery] = useState(params.get("search") ?? "");
  const [declining, setDeclining] = useState<ShopOrder | null>(null);

  // A search from the desktop bar arrives as ?search=.
  const asked = params.get("search") ?? "";
  const [seenAsked, setSeenAsked] = useState(asked);
  if (asked !== seenAsked) {
    setSeenAsked(asked);
    setQuery(asked);
    setFilter("all");
  }

  useEffect(() => {
    let active = true;
    const load = () =>
      fetch("/api/shop/orders", { cache: "no-store" })
        .then(async (r) => {
          if (r.status === 404) return "none" as const;
          if (!r.ok) throw new Error("orders");
          return (await r.json()) as { orders: ShopOrder[]; replyMinutes: number };
        })
        .then((d) => {
          if (!active) return;
          if (d === "none") return setState("none");
          setOrders(d.orders);
          setReplyMinutes(d.replyMinutes);
          setState("ready");
        })
        .catch(() => active && setState((s) => (s === "ready" ? s : "error")));
    void load();
    // New orders arrive while the page is open: look again every half minute and when it comes back into view.
    const timer = setInterval(() => document.visibilityState === "visible" && void load(), REFRESH_MS);
    const onShow = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("order-status-changed", onShow);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("order-status-changed", onShow);
    };
  }, [attempt, setOrders, setReplyMinutes]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const { busy, confirm, markReady } = useOrderSteps((id, to) => {
    if (to) setOrders((list) => list?.map((o) => (o.id === id ? { ...o, status: to } : o)) ?? list);
    reload();
  });

  const groups = useMemo(() => {
    const g: Record<OrderGroup, ShopOrder[]> = { new: [], active: [], completed: [], cancelled: [] };
    for (const o of orders ?? []) g[groupOf(o)].push(o);
    // The oldest new order is the most urgent.
    g.new.reverse();
    return g;
  }, [orders]);

  const searched = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#/, "");
    if (!q) return null;
    return (orders ?? []).filter((o) => o.buyer.name.toLowerCase().includes(q) || shortOrderId(o.id).toLowerCase().includes(q) || o.items.some((i) => i.name.toLowerCase().includes(q)));
  }, [orders, query]);

  const deskRows = useMemo(() => {
    const base = searched ?? orders ?? [];
    return filter === "all" ? [...groups.new, ...base.filter((o) => groupOf(o) !== "new")].filter((o) => base.includes(o)) : base.filter((o) => groupOf(o) === filter);
  }, [searched, orders, filter, groups.new]);

  const counts = { new: groups.new.length, active: groups.active.length, completed: groups.completed.length, cancelled: groups.cancelled.length };
  const actions = { busy, confirm, markReady, decline: setDeclining };

  const phoneBar = (
    <header className="pk-topbar pk-shell-mobile-only">
      <h1 className="m-0 text-title font-semibold text-ink">Orders</h1>
    </header>
  );

  let phoneBody;
  let deskBody;
  if (state === "loading") {
    phoneBody = <div aria-busy="true" aria-label="Loading your orders">{Array.from({ length: 5 }, (_, i) => <ListRowSkeleton key={i} />)}</div>;
    deskBody = <Skeleton className="h-[420px] rounded-[var(--radius-lg)]" />;
  } else if (state === "error") {
    phoneBody = deskBody = (
      <Banner tone="danger" title="Your orders didn't load" className="mx-4 lg:mx-0" actions={<Button size="sm" onClick={() => { setState("loading"); reload(); }}>Try again</Button>}>
        Check your connection, then try again.
      </Banner>
    );
  } else if (state === "none") {
    phoneBody = deskBody = (
      <EmptyState icon={Icons.shop} title="Open your shop first" action={<Button variant="primary" href="/shop/open">Open my shop</Button>}>
        Add your shop&rsquo;s name and market, then buyers can order.
      </EmptyState>
    );
  } else if (!orders?.length) {
    phoneBody = deskBody = (
      <EmptyState icon={Icons.ordersShop} title="No orders yet" action={<Button href="/shop/products">See your products</Button>}>
        When someone orders, it shows here and on your phone. Reply within {replyMinutes} minutes.
      </EmptyState>
    );
  } else {
    const list = (rows: ShopOrder[]) => (
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {rows.map((o) => (
          <li key={o.id}>
            <OrderCard order={o} {...actions} />
          </li>
        ))}
      </ul>
    );
    const section = (title: string, rows: ShopOrder[]) =>
      rows.length > 0 && (
        <section className="flex flex-col gap-3" aria-label={title}>
          <h2 className="m-0 text-body font-semibold text-ink">
            {title} ({formatNumber(rows.length)})
          </h2>
          {list(rows)}
        </section>
      );
    phoneBody = searched ? (
      searched.length ? list(searched) : <NoMatch query={query} onClear={() => setQuery("")} />
    ) : tab === "open" ? (
      counts.new + counts.active ? (
        <>
          {counts.new > 0 && (
            <Banner tone="warning" icon={Clock3}>
              Reply to new orders within {replyMinutes === 60 ? "1 hour" : `${replyMinutes} minutes`}, or they cancel by themselves.
            </Banner>
          )}
          {section("New", groups.new)}
          {section("Active", groups.active)}
        </>
      ) : (
        <EmptyState icon={Icons.ordersShop} title="Nothing to do right now" className="py-8">
          New orders show here first.
        </EmptyState>
      )
    ) : (tab === "completed" ? groups.completed : groups.cancelled).length ? (
      list(tab === "completed" ? groups.completed : groups.cancelled)
    ) : (
      <EmptyState icon={Icons.ordersShop} title={tab === "completed" ? "No completed orders yet" : "No cancelled orders"} className="py-8" />
    );
    deskBody = deskRows.length ? <OrderTable rows={deskRows} {...actions} /> : <NoMatch query={query} onClear={() => { setQuery(""); setFilter("all"); }} />;
  }

  return (
    <>
      {phoneBar}
      <ShopDesktopBar shop={shop} />
      {/* Phones and tablets */}
      <div className="flex flex-col lg:hidden">
        <Tabs
          label="Orders"
          className="sticky top-[var(--topbar-h,56px)] z-[1] bg-bg px-4"
          value={tab}
          onChange={(t) => {
            setTab(t);
            setQuery("");
          }}
          options={[
            { value: "open", label: `Open${state === "ready" ? ` (${formatNumber(counts.new + counts.active)})` : ""}` },
            { value: "completed", label: "Completed" },
            { value: "cancelled", label: "Cancelled" },
          ]}
        />
        <div className="mx-auto flex w-full max-w-[640px] flex-col gap-4 px-4 pb-8 pt-4">
          {state === "ready" && (orders?.length ?? 0) > 0 && (
            <SearchField label="Search by buyer or order" placeholder="Search by buyer or order" value={query} onChange={(e) => setQuery(e.target.value)} />
          )}
          {phoneBody}
        </div>
      </div>

      {/* Desktop */}
      <ShellColumns wide className="hidden lg:block lg:pt-6">
        <div className="flex flex-col gap-4 pb-8">
          <div className="flex flex-col gap-1">
            <h1 className="m-0 text-headline text-ink">Orders</h1>
            {state === "ready" && (
              <p className="m-0 text-body-sm text-ink-muted">
                {formatNumber(counts.new)} new · {formatNumber(counts.active)} active · reply to new orders within {replyMinutes === 60 ? "1 hour" : `${replyMinutes} minutes`}
              </p>
            )}
          </div>
          {state === "ready" && (orders?.length ?? 0) > 0 && (
            <div className="flex items-center justify-between gap-4">
              <ChipRow label="Show">
                {(
                  [
                    ["all", "All", orders?.length ?? 0],
                    ["new", "New", counts.new],
                    ["active", "Active", counts.active],
                    ["completed", "Completed", null],
                    ["cancelled", "Cancelled", null],
                  ] as const
                ).map(([key, label, n]) => (
                  <Chip key={key} selected={filter === key} onClick={() => setFilter(key)}>
                    {label}
                    {n !== null ? ` (${formatNumber(n)})` : ""}
                  </Chip>
                ))}
              </ChipRow>
              <SearchField label="Search by buyer or order" placeholder="Search by buyer or order" value={query} onChange={(e) => setQuery(e.target.value)} className="w-[280px] flex-none" />
            </div>
          )}
          {deskBody}
        </div>
      </ShellColumns>

      <DeclineSheet order={declining} onClose={() => setDeclining(null)} onDone={() => { setDeclining(null); reload(); }} />
    </>
  );
}

function NoMatch({ query, onClear }: { query: string; onClear: () => void }) {
  return (
    <EmptyState icon={Icons.search} title="No orders found" action={<Button onClick={onClear}>Show all orders</Button>} className="py-8">
      {query.trim() ? `Nothing matches “${query.trim()}”.` : "No orders here."}
    </EmptyState>
  );
}

interface ActionProps {
  busy: string | null;
  confirm: (o: ShopOrder) => void;
  markReady: (o: ShopOrder) => void;
  decline: (o: ShopOrder) => void;
}

/** The buttons for the order's next step: Decline/Confirm, Mark ready, Hand over. */
function NextStep({ order: o, busy, confirm, markReady, decline, compact }: ActionProps & { order: ShopOrder; compact?: boolean }) {
  const router = useRouter();
  if (o.method !== "pickup") return null;
  if (o.status === "order_placed") {
    return (
      <div className="flex flex-none gap-2">
        <Button size="sm" onClick={() => decline(o)}>
          Decline
        </Button>
        <Button size="sm" variant="primary" loading={busy === `${o.id}:approved`} onClick={() => confirm(o)}>
          Confirm
        </Button>
      </div>
    );
  }
  if (o.status === "approved") {
    return (
      <Button size="sm" variant={compact ? "secondary" : "primary"} loading={busy === `${o.id}:ready_for_pickup`} onClick={() => markReady(o)} className="flex-none">
        Mark ready
      </Button>
    );
  }
  if (o.status === "ready_for_pickup" || o.status === "arrived") {
    return (
      <Button size="sm" variant="primary" icon={Icons.walkIn} onClick={() => router.push(`/shop/orders/${o.id}`)} className="flex-none">
        Hand over
      </Button>
    );
  }
  return null;
}

function OrderCard({ order: o, ...actions }: ActionProps & { order: ShopOrder }) {
  const pill = pillOf(o);
  return (
    <article className="flex flex-col rounded-[var(--radius-lg)] border border-line bg-surface">
      <Link href={`/shop/orders/${o.id}`} className="flex flex-col gap-3 rounded-t-[var(--radius-lg)] p-4 hover:bg-fill-hover">
        <div className="flex items-start gap-3">
          <Avatar name={o.buyer.name} src={o.buyer.avatar} size="md" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-body font-semibold text-ink">{o.buyer.name}</span>
            <span className="text-caption text-ink-muted">
              {shortOrderId(o.id)} · {whenPlaced(o.createdAt)}
            </span>
          </div>
          <StatusPill tone={pill.tone} className="flex-none">
            {pill.label}
          </StatusPill>
        </div>
        <div className="flex items-start justify-between gap-3 text-body">
          <span className="min-w-0 text-ink">{itemsLine(o)}</span>
          <span className="flex-none font-semibold text-ink">{formatMoney(o.total)}</span>
        </div>
      </Link>
      <div className={cn("flex min-h-14 items-center justify-between gap-3 border-t border-line px-4 py-2")}>
        <span className="min-w-0 truncate text-caption text-ink-muted">{footLine(o)}</span>
        <NextStep order={o} {...actions} />
      </div>
    </article>
  );
}

function OrderTable({ rows, ...actions }: ActionProps & { rows: ShopOrder[] }) {
  return (
    <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-line bg-surface">
      <table className="pk-table w-full">
        <caption className="sr-only">Your orders</caption>
        <thead>
          <tr>
            <th scope="col">Buyer</th>
            <th scope="col">Items</th>
            <th scope="col" className="text-right">
              Total
            </th>
            <th scope="col">Status</th>
            <th scope="col">
              <span className="sr-only">Next step</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((o) => {
            const pill = pillOf(o);
            return (
              <tr key={o.id} className={cn(o.status === "order_placed" && "bg-brand-soft/40")}>
                <td>
                  <Link href={`/shop/orders/${o.id}`} className="flex min-w-0 items-center gap-3 hover:underline">
                    <Avatar name={o.buyer.name} src={o.buyer.avatar} size="sm" />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-medium text-ink">{o.buyer.name}</span>
                      <span className="text-caption text-ink-muted">
                        {shortOrderId(o.id)} · {whenPlaced(o.createdAt)}
                      </span>
                    </span>
                  </Link>
                </td>
                <td className="max-w-[360px]">
                  <span className="line-clamp-2 text-ink">{itemsLine(o)}</span>
                </td>
                <td className="pk-num text-right">{formatMoney(o.total)}</td>
                <td>
                  <StatusPill tone={pill.tone}>{pill.label}</StatusPill>
                </td>
                <td>
                  <div className="flex justify-end">
                    <NextStep order={o} {...actions} compact />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

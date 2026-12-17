"use client";

import { useCallback, useEffect, useMemo, useState, type ElementType } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { ChevronRight, Download, Flag, Phone, Scale, Search } from "lucide-react";
import { Avatar, Banner, Button, Chip, ChipRow, Dialog, EmptyState, ListRowSkeleton, SearchField, Skeleton, StatusPill, TextArea } from "@/components/pk";
import { Icons } from "@/components/icons";
import { useAuthStore } from "@/store/authStore";
import { formatMoney, formatNumber } from "@/lib/format";
import { hasAdminPermission } from "@/lib/adminPermissions";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ types */

interface Dashboard {
  queues: {
    verify: { count: number; oldestSince: string | null };
    reports: { count: number; urgent: number };
    disputes: { count: number; dueToday: number };
    noReply: { count: number; oldestMinutes: number | null };
  };
  stats: { ordersToday: number; ordersChange: number | null; valueToday: number; newShops: number; buyers: number; buyersChange: number | null };
  perDay: { date: string; count: number }[];
  activity: { id: string; who: string; text: string; at: string }[];
  markets: { id: string; name: string; shops: number; orders: number; value: number }[];
}

const tz = { timeZone: "Africa/Lusaka" } as const;
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { ...tz, hour: "2-digit", minute: "2-digit", hour12: false });
const dayShort = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { ...tz, day: "numeric", month: "short" });

function since(iso: string | null) {
  if (!iso) return null;
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"}`;
}

function waited(mins: number) {
  return mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, "0")} min`;
}

function greeting() {
  const h = Number(new Date().toLocaleTimeString("en-GB", { ...tz, hour: "2-digit", hour12: false }));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/* --------------------------------------------------------------- pieces */

function QueueCard({ icon: Icon, tone, title, count, note, href }: { icon: ElementType; tone: "warning" | "danger"; title: string; count: number; note: string; href?: string }) {
  const body = (
    <>
      <span className={cn("flex h-10 w-10 flex-none items-center justify-center rounded-[var(--radius-md)]", tone === "danger" ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning")}>
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body-sm text-ink-muted">{title}</span>
        <span className="flex items-baseline gap-2">
          <span className="text-title font-bold text-ink">{formatNumber(count)}</span>
          <span className="truncate text-caption text-ink-muted">{note}</span>
        </span>
      </span>
      {href && <ChevronRight className="h-5 w-5 flex-none text-ink-muted" aria-hidden />}
    </>
  );
  const cls = "flex min-h-[76px] items-center gap-3 rounded-[var(--radius-lg)] border border-line bg-surface px-4 py-3";
  return href ? (
    <Link href={href} className={cn(cls, "hover:bg-fill-hover")}>
      {body}
    </Link>
  ) : (
    <div className={cls} title="Comes with the Reports page in Phase 8">
      {body}
    </div>
  );
}

function Stat({ label, value, change, note }: { label: string; value: string; change?: number | null; note: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-[var(--radius-lg)] border border-line bg-surface px-4 py-3">
      <span className="text-body-sm text-ink-muted">{label}</span>
      <span className="text-title font-bold text-ink">{value}</span>
      <span className="text-caption text-ink-muted">
        {change != null && <b className={cn("mr-1 font-semibold", change >= 0 ? "text-success" : "text-danger")}>{change >= 0 ? `+${change}%` : `${change}%`}</b>}
        {note}
      </span>
    </div>
  );
}

/** Orders per day: one series in the brand colour, the biggest day labelled, and the same numbers as a table. */
function OrdersChart({ days }: { days: Dashboard["perDay"] }) {
  const [asTable, setAsTable] = useState(false);
  const max = Math.max(0, ...days.map((d) => d.count));
  const top = max <= 4 ? 4 : Math.ceil(max / 4 / (max > 40 ? 10 : 5)) * 4 * (max > 40 ? 10 : 5);
  const ticks = [top, (top * 3) / 4, top / 2, top / 4, 0];
  const best = max > 0 ? days.findIndex((d) => d.count === max) : -1;
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4" aria-labelledby="orders-chart">
      <div className="flex items-center justify-between">
        <h2 id="orders-chart" className="m-0 text-body font-semibold text-ink">
          Orders per day
        </h2>
        <button type="button" onClick={() => setAsTable((v) => !v)} className="min-h-11 text-body-sm font-semibold text-ink-brand underline underline-offset-2">
          {asTable ? "View as chart" : "View as table"}
        </button>
      </div>
      {asTable ? (
        <table className="w-full text-body-sm">
          <thead>
            <tr className="text-left text-caption text-ink-muted">
              <th className="py-2 font-medium">Day</th>
              <th className="py-2 text-right font-medium">Orders</th>
            </tr>
          </thead>
          <tbody>
            {[...days].reverse().map((d) => (
              <tr key={d.date} className="border-t border-line">
                <td className="py-2 text-ink">{dayShort(d.date)}</td>
                <td className="py-2 text-right font-medium text-ink">{d.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="flex gap-2">
          <div className="flex h-[200px] flex-none flex-col justify-between text-right text-caption text-ink-muted" aria-hidden>
            {ticks.map((t) => (
              <span key={t} className="-my-2 leading-4">
                {Math.round(t)}
              </span>
            ))}
          </div>
          <div className="relative min-w-0 flex-1">
            <div className="pointer-events-none absolute inset-x-0 top-0 flex h-[200px] flex-col justify-between" aria-hidden>
              {ticks.map((t) => (
                <span key={t} className={cn("h-px w-full", t === 0 ? "bg-line-strong" : "bg-line")} />
              ))}
            </div>
            <ol className="relative m-0 flex h-[200px] list-none items-end gap-1.5 p-0" aria-label="Orders per day, last 14 days">
              {days.map((d, i) => {
                const h = top ? (d.count / top) * 100 : 0;
                return (
                  <li key={d.date} className="relative flex h-full min-w-0 flex-1 items-end justify-center" aria-label={`${dayShort(d.date)}: ${d.count} orders`}>
                    <span className="block w-full max-w-7 rounded-t-[4px] bg-[var(--brand)]" style={{ height: d.count ? `max(${h}%, 3px)` : 0 }} />
                    {i === best && (
                      <span className="absolute text-caption font-semibold text-ink" style={{ bottom: `calc(${h}% + 4px)` }} aria-hidden>
                        {d.count}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
            <div className="mt-2 flex gap-1.5 text-caption text-ink-muted" aria-hidden>
              {days.map((d, i) => (
                <span key={d.date} className={cn("flex w-0 min-w-0 flex-1 justify-center whitespace-nowrap", i === days.length - 1 && "font-semibold text-ink")}>
                  {i === days.length - 1 ? "Today" : (days.length - 1 - i) % 3 === 0 ? dayShort(d.date).split(" ")[0] : ""}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------- dashboard */

export function AdminDashboard() {
  const user = useAuthStore((s) => s.user);
  const [data, setData] = useState<Dashboard | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    fetch("/api/admin/dashboard")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => live && setData(d))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [attempt]);

  if (failed)
    return (
      <div className="p-6">
        <EmptyState icon={Icons.error} title="The dashboard didn't load" action={<Button variant="primary" onClick={() => { setFailed(false); setAttempt((n) => n + 1); }}>Try again</Button>}>
          Check your connection and try again.
        </EmptyState>
      </div>
    );

  const q = data?.queues;
  const totals = data?.markets.reduce((t, m) => ({ shops: t.shops + m.shops, orders: t.orders + m.orders, value: t.value + m.value }), { shops: 0, orders: 0, value: 0 });

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-5 px-4 pb-10 pt-4 lg:px-6 lg:pt-6">
      <div className="hidden lg:block">
        <h1 className="m-0 text-headline font-bold text-ink">
          {greeting()}, {user?.firstName}
        </h1>
        <p className="mb-0 mt-1 text-body text-ink-muted">Here&apos;s what needs the team today.</p>
      </div>

      {!data ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-busy="true" aria-label="Loading">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[76px] w-full" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <QueueCard icon={Icons.verified} tone="warning" title="Shops to verify" count={q!.verify.count} note={q!.verify.oldestSince ? `Oldest waiting ${since(q!.verify.oldestSince)}` : "None waiting"} href="/admin/verify" />
            <QueueCard icon={Flag} tone="danger" title="Reports" count={q!.reports.count} note={q!.reports.urgent ? `${q!.reports.urgent} marked urgent` : "Open"} />
            <QueueCard icon={Scale} tone="warning" title="Disputes" count={q!.disputes.count} note={q!.disputes.dueToday ? `${q!.disputes.dueToday} reply due today` : "Open"} />
            <QueueCard icon={Icons.time} tone="warning" title="Orders with no reply" count={q!.noReply.count} note={q!.noReply.oldestMinutes != null ? `Oldest ${waited(q!.noReply.oldestMinutes)}` : "Over 30 minutes"} href="/admin/orders?filter=no_reply" />
          </div>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Stat label="Orders today" value={formatNumber(data.stats.ordersToday)} change={data.stats.ordersChange} note="vs yesterday so far" />
            <Stat label="Order value today" value={formatMoney(data.stats.valueToday)} note="so far" />
            <Stat label="New shops" value={formatNumber(data.stats.newShops)} note="last 7 days" />
            <Stat label="Buyers who ordered" value={formatNumber(data.stats.buyers)} change={data.stats.buyersChange} note="last 7 days" />
          </div>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <OrdersChart days={data.perDay} />
            <section className="flex flex-col gap-1 rounded-[var(--radius-lg)] border border-line bg-surface p-4" aria-labelledby="activity">
              <h2 id="activity" className="m-0 pb-2 text-body font-semibold text-ink">
                Latest activity
              </h2>
              {data.activity.length === 0 && <p className="m-0 text-body-sm text-ink-muted">Nothing yet today.</p>}
              {data.activity.map((a) => (
                <div key={a.id} className="flex items-start gap-3 py-2">
                  <Avatar name={a.who} size="md" kind="shop" />
                  <span className="min-w-0 flex-1 text-body-sm text-ink">{a.text}</span>
                  <span className="flex-none text-caption text-ink-muted">{hhmm(a.at)}</span>
                </div>
              ))}
            </section>
          </div>
          <section className="flex flex-col gap-2" aria-labelledby="markets-today">
            <h2 id="markets-today" className="m-0 text-title-sm text-ink">
              Markets today
            </h2>
            <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-line bg-surface">
              <table className="w-full min-w-[520px] text-body-sm">
                <thead className="bg-fill-muted text-caption text-ink-muted">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">Market</th>
                    <th className="px-4 py-3 text-right font-medium">Shops</th>
                    <th className="px-4 py-3 text-right font-medium">Orders today</th>
                    <th className="px-4 py-3 text-right font-medium">Value today</th>
                  </tr>
                </thead>
                <tbody>
                  {data.markets.map((m) => (
                    <tr key={m.id} className="border-t border-line">
                      <td className="px-4 py-3 text-ink">
                        {m.name}
                        {m.shops === 0 && <StatusPill tone="neutral" className="ml-2">No shops yet</StatusPill>}
                      </td>
                      <td className="px-4 py-3 text-right text-ink">{m.shops}</td>
                      <td className="px-4 py-3 text-right text-ink">{m.orders}</td>
                      <td className="px-4 py-3 text-right text-ink">{formatMoney(m.value)}</td>
                    </tr>
                  ))}
                  <tr className="border-t border-line bg-fill-muted font-semibold text-ink">
                    <td className="px-4 py-3">Total</td>
                    <td className="px-4 py-3 text-right">{totals!.shops}</td>
                    <td className="px-4 py-3 text-right">{totals!.orders}</td>
                    <td className="px-4 py-3 text-right">{formatMoney(totals!.value)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- orders */

type Filter = "all" | "no_reply" | "waiting" | "ready" | "collected" | "cancelled" | "disputes";
interface Row {
  id: string;
  ref: string;
  buyer: string;
  shop: { id: string; name: string; hasPhone: boolean };
  total: number;
  status: "no_reply" | "waiting" | "confirmed" | "ready" | "collected" | "cancelled";
  waitingMinutes: number | null;
  dispute: boolean;
}
interface OrdersData {
  orders: Row[];
  total: number;
  page: number;
  totalPages: number;
  counts: Record<Filter, number>;
  today: { count: number; value: number };
}

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "no_reply", label: "No reply after 30 minutes" },
  { key: "waiting", label: "Awaiting shop" },
  { key: "ready", label: "Ready" },
  { key: "collected", label: "Collected" },
  { key: "cancelled", label: "Cancelled" },
  { key: "disputes", label: "Disputes" },
];

function StatusCell({ row }: { row: Row }) {
  if (row.dispute) return <StatusPill tone="danger">Dispute open</StatusPill>;
  switch (row.status) {
    case "no_reply":
      return <StatusPill tone="warning">No reply {waited(row.waitingMinutes ?? 0)}</StatusPill>;
    case "waiting":
      return <StatusPill tone="warning">Awaiting shop</StatusPill>;
    case "confirmed":
      return <StatusPill tone="info">Confirmed</StatusPill>;
    case "ready":
      return <StatusPill tone="info">Ready for pickup</StatusPill>;
    case "collected":
      return <StatusPill tone="success">Collected</StatusPill>;
    default:
      return <StatusPill tone="neutral">Cancelled</StatusPill>;
  }
}

export function AdminOrders() {
  const params = useSearchParams();
  const router = useRouter();
  const filter = (FILTERS.find((f) => f.key === params.get("filter"))?.key ?? "all") as Filter;
  const [q, setQ] = useState(params.get("q") ?? "");
  const [query, setQuery] = useState(q);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<OrdersData | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [cancelling, setCancelling] = useState<Row | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const role = useAuthStore((s) => s.user?.adminRole);
  const canCancel = hasAdminPermission(role || "super_admin", "transactions:write");

  // Typing settles for a moment before it searches.
  useEffect(() => {
    const t = window.setTimeout(() => setQuery(q), 350);
    return () => window.clearTimeout(t);
  }, [q]);

  useEffect(() => {
    let live = true;
    const search = new URLSearchParams({ filter, page: String(page), ...(query.trim() ? { q: query.trim() } : {}) });
    fetch(`/api/admin/orders?${search}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        if (!live) return;
        setData(d);
        setFailed(false);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [filter, query, page, attempt]);

  const setFilter = (f: Filter) => {
    setPage(1);
    router.replace(f === "all" ? "/admin/orders" : `/admin/orders?filter=${f}`, { scroll: false });
  };

  const call = async (row: Row) => {
    const res = await fetch(`/api/admin/orders/${row.id}/phone`, { method: "POST" }).catch(() => null);
    const d = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok || !d.phone) return toast.error(d.error || "No number for this shop");
    window.location.href = `tel:${d.phone}`;
  };

  const cancel = async () => {
    if (!cancelling) return;
    setBusy(true);
    const res = await fetch(`/api/admin/orders/${cancelling.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "cancel", reason }) }).catch(() => null);
    setBusy(false);
    const d = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) return toast.error(d.error || "Couldn't cancel. Try again.");
    toast.success(`Cancelled ${cancelling.ref}. The buyer and shop were told.`);
    setCancelling(null);
    setReason("");
    setAttempt((n) => n + 1);
    window.dispatchEvent(new Event("admin-alerts-refresh"));
  };

  const exportHref = useMemo(() => `/api/admin/orders?${new URLSearchParams({ filter, format: "csv", ...(query.trim() ? { q: query.trim() } : {}) })}`, [filter, query]);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-4 px-4 pb-10 pt-4 lg:px-6 lg:pt-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-headline font-bold text-ink">Orders</h1>
          {data && (
            <p className="mb-0 mt-1 text-body text-ink-muted">
              {formatNumber(data.today.count)} today · {formatMoney(data.today.value)}
            </p>
          )}
        </div>
        <Button variant="ghost" icon={Download} href={exportHref} className="text-ink-brand">
          Export
        </Button>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <ChipRow label="Show" className="min-w-0 flex-1">
          {FILTERS.map((f) => (
            <Chip key={f.key} selected={filter === f.key} onClick={() => setFilter(f.key)}>
              {f.label}
              {data && f.key !== "all" && (f.key === "no_reply" || f.key === "disputes") ? ` (${data.counts[f.key]})` : ""}
            </Chip>
          ))}
        </ChipRow>
        <SearchField label="Search orders" placeholder="Search order, buyer or shop" value={q} onChange={(e) => setQ(e.target.value)} className="lg:w-80" />
      </div>

      {filter === "no_reply" && data && data.counts.no_reply > 0 && (
        <Banner tone="warning" icon={Icons.time} title={`${data.counts.no_reply} ${data.counts.no_reply === 1 ? "order has" : "orders have"} waited over 30 minutes for the shop`}>
          They cancel on their own at 1 hour. You can call the shop, or cancel now and tell the buyer.
        </Banner>
      )}

      {failed ? (
        <EmptyState icon={Icons.error} title="Orders didn't load" action={<Button variant="primary" onClick={reload}>Try again</Button>}>
          Check your connection and try again.
        </EmptyState>
      ) : !data ? (
        <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading orders">
          <ListRowSkeleton />
          <ListRowSkeleton />
          <ListRowSkeleton />
        </div>
      ) : data.orders.length === 0 ? (
        <EmptyState icon={query ? Search : Icons.ordersShop} title={query ? "No orders match" : filter === "no_reply" ? "No orders waiting" : "No orders here"}>
          {query ? "Try a shop name, a buyer's name or an order number like E52A21." : filter === "no_reply" ? "Every new order has been answered within 30 minutes." : "Orders show here as they come in."}
        </EmptyState>
      ) : (
        <>
          {/* Desktop: the table. */}
          <div className="hidden overflow-hidden rounded-[var(--radius-lg)] border border-line bg-surface md:block">
            <table className="w-full text-body-sm">
              <thead className="bg-fill-muted text-caption text-ink-muted">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Order</th>
                  <th className="px-4 py-3 text-left font-medium">Buyer</th>
                  <th className="px-4 py-3 text-left font-medium">Shop</th>
                  <th className="px-4 py-3 text-right font-medium">Total</th>
                  <th className="px-4 py-3 text-left font-medium">Status</th>
                  <th className="px-4 py-3">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.orders.map((o) => (
                  <tr key={o.id} className="border-t border-line">
                    <td className="px-4 py-3 font-semibold text-ink">{o.ref}</td>
                    <td className="px-4 py-3 text-ink">{o.buyer}</td>
                    <td className="px-4 py-3 text-ink">{o.shop.name}</td>
                    <td className="px-4 py-3 text-right text-ink">{formatMoney(o.total)}</td>
                    <td className="px-4 py-3">
                      <StatusCell row={o} />
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex items-center justify-end gap-2">
                        {o.status === "no_reply" && (
                          <>
                            {o.shop.hasPhone && (
                              <Button variant="secondary" size="sm" icon={Phone} onClick={() => void call(o)}>
                                Call shop
                              </Button>
                            )}
                            {canCancel && (
                              <Button variant="ghost" size="sm" className="text-ink-brand" onClick={() => setCancelling(o)}>
                                Cancel
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Phones: one card per order. */}
          <ul className="m-0 flex list-none flex-col gap-2 p-0 md:hidden">
            {data.orders.map((o) => (
              <li key={o.id} className="flex flex-col gap-2 rounded-[var(--radius-lg)] border border-line bg-surface p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-body font-semibold text-ink">{o.ref}</span>
                  <span className="text-body font-semibold text-ink">{formatMoney(o.total)}</span>
                </div>
                <span className="text-body-sm text-ink-muted">
                  {o.buyer} · {o.shop.name}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusCell row={o} />
                  {o.status === "no_reply" && (
                    <span className="ml-auto flex gap-2">
                      {o.shop.hasPhone && (
                        <Button variant="secondary" size="sm" icon={Phone} onClick={() => void call(o)}>
                          Call shop
                        </Button>
                      )}
                      {canCancel && (
                        <Button variant="ghost" size="sm" className="text-ink-brand" onClick={() => setCancelling(o)}>
                          Cancel
                        </Button>
                      )}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {data.totalPages > 1 && (
            <div className="flex items-center justify-between gap-3">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Newer
              </Button>
              <span className="text-body-sm text-ink-muted">
                Page {data.page} of {data.totalPages}
              </span>
              <Button variant="secondary" size="sm" disabled={page >= data.totalPages} onClick={() => setPage((p) => p + 1)}>
                Older
              </Button>
            </div>
          )}
        </>
      )}

      <Dialog
        open={Boolean(cancelling)}
        onOpenChange={(o) => !o && setCancelling(null)}
        title={`Cancel ${cancelling?.ref ?? "order"}?`}
        description={`The buyer and ${cancelling?.shop.name ?? "the shop"} are told, and the items go back into stock. This can't be undone.`}
        actions={
          <>
            <Button variant="secondary" onClick={() => setCancelling(null)}>
              Keep order
            </Button>
            <Button variant="danger" loading={busy} onClick={() => void cancel()} disabled={reason.trim().length < 5}>
              Cancel order
            </Button>
          </>
        }
      >
        <TextArea label="Why?" rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} help="Shown to the buyer and the shop." />
      </Dialog>
    </div>
  );
}

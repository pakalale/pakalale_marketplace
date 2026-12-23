"use client";

import Image from "next/image";
import { useKept } from "@/lib/pageMemory";
import { cdnLoader } from "@/lib/cdnImage";
import { useCallback, useEffect, useState } from "react";
import { Icons } from "@/components/icons";
import { Banner, Button, EmptyState, IconButton, SegmentedControl, ShellColumns, Skeleton } from "@/components/pk";
import { formatMoney, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Change, ShopDesktopBar, Stat } from "./ShopHome";
import { useAuthStore } from "@/store/authStore";
import { useOwnShop } from "./useOwnShop";

type Range = "7" | "30" | "90";
type SourceKey = "feed" | "search" | "shop_page" | "other";

interface Bar {
  from: string;
  to: string;
  total: number;
  count: number;
}

interface Analytics {
  range: number;
  from: string;
  to: string;
  sales: { total: number; change: number | null };
  orders: { count: number; change: number };
  viewers: { count: number; change: number | null };
  orderedRate: number | null;
  bucket: "day" | "week";
  bars: Bar[];
  sources: { key: SourceKey; views: number }[];
  top: { id: string; name: string; photo: string | null; units: number; total: number; isService: boolean }[];
  notes: string[];
}

const SOURCE_LABEL: Record<SourceKey, string> = { feed: "Feed", search: "Search", shop_page: "Your shop page", other: "Links and other" };

// Day keys are Lusaka dates; noon keeps them on the right day in any zone.
const atNoon = (key: string) => new Date(`${key}T12:00:00+02:00`);
// en-GB writes "Sept"; the rest of the app writes three letters.
const fmt = (key: string, o: Intl.DateTimeFormatOptions) => atNoon(key).toLocaleDateString("en-GB", { ...o, timeZone: "Africa/Lusaka" }).replace(",", "").replace("Sept", "Sep");
const dayLong = (key: string) => fmt(key, { weekday: "short", day: "numeric", month: "short" });
const dayShort = (key: string) => fmt(key, { day: "numeric", month: "short" });

function barTitle(b: Bar, bucket: "day" | "week") {
  return bucket === "week" && b.from !== b.to ? `${dayShort(b.from)} to ${dayShort(b.to)}` : dayLong(b.from);
}

function salesLine(b: Bar) {
  return `${formatMoney(b.total)} · ${b.count} ${b.count === 1 ? "sale" : "sales"}`;
}

/** A round top for the axis: 1, 2 or 5 times a power of ten, split in three. */
function niceTop(max: number) {
  if (max <= 0) return { top: 300, step: 100 };
  const rough = max / 3;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? 10 * pow;
  return { top: step * Math.ceil(max / step), step };
}

function moneyTick(n: number) {
  return n >= 10_000 ? `K${formatNumber(Math.round(n / 1000))}k` : formatMoney(n);
}

/** Sales per day (or week): one series in the brand colour, a tooltip per bar, and the same numbers as a table. */
function SalesChart({ data }: { data: Analytics }) {
  const [asTable, setAsTable] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const bars = data.bars;
  const max = Math.max(0, ...bars.map((b) => b.total));
  const { top, step } = niceTop(max);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => top - i * step);
  const best = max > 0 ? bars.findIndex((b) => b.total === max) : -1;
  const today = bars.length - 1;
  const many = bars.length > 14;
  // Thin the date labels so they never touch: every week for days, every third week for weeks.
  const every = bars.length <= 8 ? 1 : data.bucket === "week" ? 3 : 7;
  const title = data.bucket === "week" ? "Sales per week" : "Sales per day";
  const showLabel = (i: number) => (today - i) % every === 0 && (i === today || today - i >= every || every === 1);
  const label = (b: Bar, i: number) => (i === today ? (data.bucket === "day" ? "Today" : "This week") : data.bucket === "week" || many ? dayShort(b.from) : fmt(b.from, { weekday: "short" }));

  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4" aria-labelledby="chart-title">
      <div className="flex items-center justify-between gap-3">
        <h2 id="chart-title" className="m-0 text-body font-semibold text-ink">
          {title}
        </h2>
        <button type="button" onClick={() => setAsTable((v) => !v)} className="relative text-body-sm font-semibold text-ink-brand underline after:absolute after:-inset-3 after:content-['']">
          {asTable ? "View as chart" : "View as table"}
        </button>
      </div>

      {asTable ? (
        <div className="max-h-[320px] overflow-y-auto">
          <table className="w-full border-collapse text-body-sm">
            <thead>
              <tr className="text-left text-caption text-ink-muted">
                <th className="py-2 font-medium">{data.bucket === "week" ? "Week" : "Day"}</th>
                <th className="py-2 text-right font-medium">Sales</th>
                <th className="py-2 text-right font-medium">Number</th>
              </tr>
            </thead>
            <tbody>
              {[...bars].reverse().map((b) => (
                <tr key={b.from} className="border-t border-line">
                  <td className="py-2 text-ink">{barTitle(b, data.bucket)}</td>
                  <td className="py-2 text-right font-medium text-ink">{formatMoney(b.total)}</td>
                  <td className="py-2 text-right text-ink-muted">{formatNumber(b.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex gap-2" onMouseLeave={() => setActive(null)}>
          {/* The y axis: quiet labels, the grid drawn behind the bars. */}
          <div className="flex h-[200px] flex-none flex-col justify-between pb-0 text-right text-caption text-ink-muted lg:h-[240px]" aria-hidden>
            {ticks.map((t) => (
              <span key={t} className="-my-2 leading-4">
                {t === 0 ? "0" : moneyTick(t)}
              </span>
            ))}
          </div>
          <div className="relative min-w-0 flex-1">
            <div className="pointer-events-none absolute inset-x-0 top-0 flex h-[200px] flex-col justify-between lg:h-[240px]" aria-hidden>
              {ticks.map((t) => (
                <span key={t} className={cn("h-px w-full", t === 0 ? "bg-line-strong" : "bg-line")} />
              ))}
            </div>
            <ol className={cn("relative m-0 flex h-[200px] list-none items-end p-0 lg:h-[240px]", many ? "gap-0.5" : "gap-2")} aria-label={`${title}, ${data.from === data.to ? "today" : `${dayLong(data.from)} to today`}`}>
              {bars.map((b, i) => {
                const h = top ? (b.total / top) * 100 : 0;
                const on = active === i;
                return (
                  <li key={b.from} className="relative flex h-full min-w-0 flex-1 justify-center">
                    <button
                      type="button"
                      className="group flex h-full w-full items-end justify-center outline-none"
                      aria-label={`${barTitle(b, data.bucket)}: ${salesLine(b)}`}
                      onMouseEnter={() => setActive(i)}
                      onFocus={() => setActive(i)}
                      onBlur={() => setActive(null)}
                      onClick={() => setActive(on ? null : i)}
                    >
                      <span
                        className={cn("block w-full max-w-10 rounded-t-[4px] bg-[var(--brand)] transition-opacity group-focus-visible:ring-2 group-focus-visible:ring-[var(--focus)]", active !== null && !on && "opacity-60")}
                        style={{ height: b.total > 0 ? `max(${h}%, 3px)` : 0 }}
                      />
                    </button>
                    {i === best && !on && (
                      <span className="pointer-events-none absolute whitespace-nowrap text-caption font-semibold text-ink" style={{ bottom: `calc(${h}% + 4px)` }} aria-hidden>
                        {moneyTick(b.total)}
                      </span>
                    )}
                    {on && (
                      <span
                        role="status"
                        className={cn("pointer-events-none absolute z-10 flex flex-col whitespace-nowrap rounded-[var(--radius-sm)] bg-[var(--ink)] px-3 py-2 text-center text-[12px] leading-4 text-[color:var(--surface)] shadow-md", i < 2 ? "left-0" : i > bars.length - 3 ? "right-0" : "left-1/2 -translate-x-1/2")}
                        style={{ bottom: `min(calc(${h}% + 8px), calc(100% - 44px))` }}
                      >
                        <span className="font-semibold">{barTitle(b, data.bucket)}</span>
                        <span>{salesLine(b)}</span>
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
            {/* Sizes sit on the wrapper: cn() reads text-caption as a colour and would drop it. */}
            <div className={`mt-2 flex text-caption ${many ? "gap-0.5" : "gap-2"}`} aria-hidden>
              {bars.map((b, i) => (
                <span key={b.from} className={cn("flex w-0 min-w-0 flex-1 whitespace-nowrap", every === 1 ? "justify-center" : i === today ? "justify-end" : i < 2 ? "justify-start" : "justify-center", i === today ? "font-semibold text-ink" : "text-ink-muted")}>
                  {showLabel(i) ? label(b, i) : ""}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function Sources({ data }: { data: Analytics }) {
  const total = data.sources.reduce((n, s) => n + s.views, 0);
  return (
    <section className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4" aria-labelledby="sources-title">
      <h2 id="sources-title" className="m-0 text-body font-semibold text-ink">
        Where buyers found you
      </h2>
      {total === 0 ? (
        <p className="m-0 text-body-sm text-ink-muted">No one opened your products in this time yet.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {data.sources.map((s) => {
            const pct = Math.round((s.views / total) * 100);
            return (
              <li key={s.key} className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-3 text-body-sm">
                  <span className="text-ink">{SOURCE_LABEL[s.key]}</span>
                  <span className="text-ink-muted">
                    <span className="font-semibold text-ink">{formatNumber(s.views)}</span> · {pct}%
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-fill-muted" aria-hidden>
                  <div className="h-full rounded-full bg-[var(--brand)]" style={{ width: `${pct}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="m-0 text-caption text-ink-muted">Counts each time someone opened one of your products.</p>
    </section>
  );
}

function TopProducts({ data, days }: { data: Analytics; days: Range }) {
  return (
    <section className="flex flex-col gap-2 rounded-[var(--radius-lg)] border border-line bg-surface p-4" aria-labelledby="top-title">
      <h2 id="top-title" className="m-0 text-body font-semibold text-ink">
        Top products by sales, {days} days
      </h2>
      {data.top.length === 0 ? (
        <p className="m-0 text-body-sm text-ink-muted">Nothing sold in this time yet.</p>
      ) : (
        <ol className="m-0 flex list-none flex-col p-0">
          {data.top.map((p, i) => (
            <li key={p.id} className="flex items-center gap-3 py-2">
              <span className="w-4 flex-none text-body-sm text-ink-muted">{i + 1}</span>
              <span className="grid size-10 flex-none place-items-center overflow-hidden rounded-[var(--radius-sm)] bg-fill-muted">
                {p.photo ? <Image src={p.photo} loader={cdnLoader(p.photo)} alt="" width={40} height={40} className="size-full object-cover" /> : <Icons.photos className="pk-ico text-ink-muted" aria-hidden />}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-body text-ink">{p.name}</span>
                <span className="text-caption text-ink-muted">
                  {formatNumber(p.units)} {p.isService ? "booked" : "sold"}
                </span>
              </span>
              <span className="flex-none text-body font-semibold text-ink">{formatMoney(p.total)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Notes({ notes }: { notes: string[] }) {
  if (!notes.length) return null;
  return (
    <section className="flex flex-col gap-2 rounded-[var(--radius-lg)] border border-line bg-surface p-4" aria-labelledby="notes-title">
      <h2 id="notes-title" className="m-0 text-body font-semibold text-ink">
        What this means
      </h2>
      <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-body-sm text-ink">
        {notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </section>
  );
}

const RANGE_OPTIONS = [
  { value: "7" as const, label: "7 days" },
  { value: "30" as const, label: "30 days" },
  { value: "90" as const, label: "90 days" },
];

/** Analytics (Phase 5d): how the shop did over 7, 30 or 90 days. */
export function ShopAnalytics() {
  const user = useAuthStore((s) => s.user);
  const shop = useOwnShop(user?.id);
  const [days, setDays] = useKept<Range>("shop-analytics:days", "7");
  // Switching range keeps the old numbers dimmed until the new ones arrive.
  const [data, setData, loaded] = useKept<Analytics | null>(`shop-analytics:${days}`, null, { carry: true });
  const [state, setState] = useState<"loading" | "ready" | "error" | "none">(data ? "ready" : "loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    fetch(`/api/shop/analytics?days=${days}`, { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 404) return "none" as const;
        if (!r.ok) throw new Error("analytics");
        return (await r.json()) as Analytics;
      })
      .then((d) => {
        if (!active) return;
        if (d === "none") return setState("none");
        setData(d);
        setState("ready");
      })
      .catch(() => active && setState((s) => (s === "ready" ? s : "error")));
    return () => {
      active = false;
    };
  }, [days, attempt, setData]);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  const versus = days === "7" ? "vs last week" : `vs the ${days} days before`;
  const range = <SegmentedControl options={RANGE_OPTIONS} value={days} onChange={setDays} label="Time range" className="lg:w-[320px]" />;

  let body;
  if (state === "none") {
    body = (
      <EmptyState icon={Icons.shop} title="Open your shop" action={<Button variant="primary" href="/shop/open">Open my shop</Button>}>
        Analytics start once buyers can find your shop.
      </EmptyState>
    );
  } else if (state === "error") {
    body = (
      <Banner tone="danger" title="Your analytics didn't load" actions={<Button size="sm" onClick={() => { setState("loading"); reload(); }}>Try again</Button>}>
        Check your connection, then try again.
      </Banner>
    );
  } else if (!data) {
    body = (
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading your analytics">
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[88px] rounded-[var(--radius-lg)]" />
          ))}
        </div>
        <Skeleton className="h-[300px] rounded-[var(--radius-lg)]" />
        <Skeleton className="h-[180px] rounded-[var(--radius-lg)]" />
      </div>
    );
  } else {
    const ordersSub = (
      <span className="text-caption">
        {data.orders.change !== 0 && (
          <span className={cn("font-medium", data.orders.change > 0 ? "text-success" : "text-danger")}>
            {data.orders.change > 0 ? "+" : ""}
            {data.orders.change}{" "}
          </span>
        )}
        <span className="text-ink-muted">{data.orders.change === 0 ? `same as before` : versus}</span>
      </span>
    );
    body = (
      <div className={cn("flex flex-col gap-3 transition-opacity lg:gap-4", !loaded && "opacity-60")} aria-busy={!loaded}>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-3">
          <Stat label="Sales" value={formatMoney(data.sales.total)} sub={<Change value={data.sales.change} suffix={data.sales.change === null ? "online and walk-in" : versus} />} href="/shop/sales" />
          <Stat label="Orders" value={formatNumber(data.orders.count)} sub={ordersSub} href="/shop/orders" />
          <Stat label="Shop views" value={formatNumber(data.viewers.count)} sub={<Change value={data.viewers.change} suffix="people" />} href="/shop/visitors" />
          <Stat label="Ordered" value={data.orderedRate === null ? "–" : `${data.orderedRate}%`} sub="of viewers" />
        </div>
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_350px] lg:items-start lg:gap-4">
          <SalesChart data={data} />
          <Sources data={data} />
        </div>
        <div className="grid gap-3 lg:grid-cols-2 lg:items-start lg:gap-4">
          <TopProducts data={data} days={days} />
          <Notes notes={data.notes} />
        </div>
      </div>
    );
  }

  return (
    <>
      <header className="pk-topbar pk-topbar-back pk-shell-mobile-only">
        <IconButton icon={Icons.back} label="Back to My shop" href="/shop/my-shop" />
        <h1 className="pk-topbar-title">Analytics</h1>
      </header>
      <ShopDesktopBar shop={shop} />
      <ShellColumns wide className="lg:pt-6">
        <div className="flex flex-col gap-3 px-4 pb-6 pt-3 lg:gap-4 lg:px-0 lg:pt-0">
          <div className="hidden items-end justify-between gap-4 lg:flex">
            <div className="flex flex-col gap-1">
              <h1 className="m-0 text-headline text-ink">Analytics</h1>
              {data && <p className="m-0 text-body-sm text-ink-muted">{dayLong(data.from)} to today</p>}
            </div>
            {state !== "none" && range}
          </div>
          {state !== "none" && <div className="lg:hidden">{range}</div>}
          {body}
        </div>
      </ShellColumns>
    </>
  );
}

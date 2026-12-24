"use client";

import Link from "next/link";
import { useState, type ElementType, type ReactNode } from "react";
import { Icons } from "@/components/icons";
import { categoryIcon } from "@/components/discover/shared";
import { Button, Composer } from "@/components/pk";
import { formatMoney, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ComposeKind } from "./ShopComposer";

/** What /api/shop/home returns (see src/lib/shopHome.ts). */
export interface NeedItem {
  kind: "orders" | "messages" | "soldout" | "looking";
  title: string;
  text: string;
  at: string;
  href: string;
  urgent: boolean;
}

export interface SetupStep {
  key: string;
  label: string;
  done: boolean;
  href: string;
}

export interface TrendRow {
  name: string;
  slug: string;
  sold: number;
  change: number | null;
  mine: boolean;
}

export interface ShopHomeData {
  shop: { id: string; name: string; logo: string | null; verified: boolean; marketName: string | null; hours: { label: string; tone: "success" | "warning" | "muted" } | null; ownerFirstName: string };
  stats: {
    salesToday: number;
    ordersToday: number;
    newOrders: number;
    views: number;
    viewsChange: number | null;
    salesWeek: number;
    salesWeekChange: number | null;
    salesMonth: number;
    salesMonthCount: number;
    pendingOrders: number;
    products: number;
    averageOrder: number | null;
  };
  week: { date: string; total: number }[];
  trending: TrendRow[];
  today: { online: { count: number; total: number }; walkIn: { count: number; total: number } };
  needs: NeedItem[];
  setup: { done: number; total: number; next: string | null; steps: SetupStep[] };
  featured: { activeUntil: string | null; nextAt: string | null };
}

const weekday = (date: string, length: "short" | "narrow") =>
  new Intl.DateTimeFormat("en-GB", { weekday: length === "short" ? "short" : "narrow", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

/**
 * The week as a soft yellow line with a fade under it. Drawn in a stretched
 * 100×40 box (the line keeps its width), with the day names below in HTML.
 */
function WeekChart({ days }: { days: { date: string; total: number }[] }) {
  const max = Math.max(...days.map((d) => d.total), 1);
  const points = days.map((d, i) => ({ x: (i / (days.length - 1)) * 100, y: 36 - (d.total / max) * 32 }));
  // Smooth curve: each segment bends through the midpoint between its points.
  const line = points.reduce((path, p, i) => {
    if (i === 0) return `M${p.x},${p.y}`;
    const prev = points[i - 1];
    const mid = (prev.x + p.x) / 2;
    return `${path} C${mid},${prev.y} ${mid},${p.y} ${p.x},${p.y}`;
  }, "");
  const today = points[points.length - 1];
  return (
    <div className="pk-week">
      <div className="pk-week-plot">
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id="pk-week-fade" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="var(--primary)" stopOpacity="0.35" />
              <stop offset="1" stopColor="var(--primary)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${line} L100,40 L0,40 Z`} fill="url(#pk-week-fade)" />
          <path d={line} fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="pk-week-dot" style={{ left: `${today.x}%`, top: `${(today.y / 40) * 100}%` }} aria-hidden />
      </div>
      <ol className="pk-week-days" aria-hidden>
        {days.map((d, i) => (
          <li key={d.date} className={cn(i === days.length - 1 && "pk-week-today")}>
            <span className="lg:hidden">{weekday(d.date, "narrow")}</span>
            <span className="hidden lg:inline">{weekday(d.date, "short")}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Sales this week: the total, the change, the chart, then today split by where it sold. */
export function SalesCard({ data, className }: { data: ShopHomeData; className?: string }) {
  const { stats, today, week } = data;
  const empty = stats.salesWeek === 0;
  return (
    <section className={cn("pk-home-card flex flex-col gap-3", className)} aria-labelledby="sales-week">
      <div className="flex items-center justify-between gap-2">
        <h2 id="sales-week" className="m-0 text-body-sm font-semibold text-ink-muted">
          Sales this week
        </h2>
        <Link href="/shop/sales" className="relative text-body-sm font-bold text-ink-brand after:absolute after:-inset-3 after:content-[''] lg:hidden">
          Sales book
        </Link>
        <span className="pk-tag hidden lg:inline-flex">7 days</span>
      </div>
      {empty ? (
        <>
          <p className="m-0 text-title text-ink">No sales yet this week</p>
          <p className="m-0 text-body-sm text-ink-muted">Orders you hand over and walk-in sales you record in the sales book add up here, day by day.</p>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="pk-big-figure">{formatMoney(stats.salesWeek)}</span>
            {stats.salesWeekChange !== null && (
              <span className={cn("pk-change", stats.salesWeekChange < 0 && "pk-change-down")}>
                <Icons.trendUp aria-hidden />
                {stats.salesWeekChange >= 0 ? "+" : ""}
                {stats.salesWeekChange}% vs last week
              </span>
            )}
          </div>
          <WeekChart days={week} />
          <dl className="pk-split">
            <div>
              <dt>Today</dt>
              <dd>{formatMoney(stats.salesToday)}</dd>
            </div>
            <div>
              <dt>Sales</dt>
              <dd>{formatNumber(today.online.count + today.walkIn.count)}</dd>
            </div>
            <div>
              <dt>Month sales</dt>
              <dd>{formatNumber(stats.salesMonthCount)}</dd>
            </div>
            <div>
              <dt>Month rev</dt>
              <dd>{formatMoney(stats.salesMonth)}</dd>
            </div>
          </dl>
        </>
      )}
      <Button icon={Icons.salesBook} href="/shop/sales" variant="secondary" block className="hidden lg:inline-flex">
        Open sales book
      </Button>
    </section>
  );
}

const NEED_ACTION: Record<NeedItem["kind"], { icon: ElementType; action: string }> = {
  orders: { icon: Icons.ordersShop, action: "Reply" },
  messages: { icon: Icons.messages, action: "Reply" },
  soldout: { icon: Icons.products, action: "Restock" },
  looking: { icon: Icons.search, action: "Answer" },
};

/**
 * Needs you now: the most urgent thing first with its one action. Phones show
 * that one and a "more" button; desktop lists them all.
 */
export function NeedsCard({ needs, className }: { needs: NeedItem[]; className?: string }) {
  const [all, setAll] = useState(false);
  if (!needs.length) return null;
  return (
    <section className={cn("pk-home-card flex flex-col gap-1 !py-3", className)} aria-labelledby="needs-title">
      <h2 id="needs-title" className="m-0 hidden items-center gap-2 pb-1 text-body font-extrabold text-ink lg:flex">
        <span className="pk-status-dot pk-status-dot-wait" aria-hidden />
        Needs you now
      </h2>
      <h2 className="sr-only lg:hidden">Needs you now</h2>
      <ul className="pk-rail-list">
        {needs.map((n, i) => {
          const look = NEED_ACTION[n.kind];
          return (
            <li key={n.kind} className={cn(i > 0 && !all && "max-lg:hidden")}>
              <div className="flex items-center gap-3 py-2">
                <span className="pk-tile relative">
                  <look.icon aria-hidden />
                  {n.urgent && <span className="pk-tile-dot" aria-label="Waiting for you" />}
                </span>
                <Link href={n.href} className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-body font-bold text-ink">{n.title}</span>
                  <span className="line-clamp-2 text-caption text-ink-muted">{n.text}</span>
                </Link>
                <Button href={n.href} variant={i === 0 ? "primary" : "secondary"} size="sm" className="flex-none">
                  {look.action}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      {needs.length > 1 && !all && (
        <button type="button" onClick={() => setAll(true)} className="self-start py-1 text-body-sm font-bold text-ink-brand lg:hidden">
          {needs.length - 1} more {needs.length === 2 ? "thing" : "things"} waiting
        </button>
      )}
    </section>
  );
}

function StatTile({ icon: Icon, value, label, href, nudge }: { icon: ElementType; value: string | null; label: string; href: string; nudge: string }) {
  return (
    <Link href={href} className="pk-stat-tile">
      <span className="pk-tile">
        <Icon aria-hidden />
      </span>
      {/* A new shop gets a next step, never a row of zeros. */}
      {value === null ? <span className="pk-stat-nudge">{nudge}</span> : <span className="pk-stat-value">{value}</span>}
      <span className="pk-stat-label">{label}</span>
    </Link>
  );
}

/** Shop views, waiting orders, average sale, products: a strip on phones, 2×2 on desktop. */
export function StatTiles({ data, className }: { data: ShopHomeData; className?: string }) {
  const s = data.stats;
  return (
    <div className={cn("pk-stat-tiles", className)}>
      <StatTile icon={Icons.views} value={s.views ? formatNumber(s.views) : null} label="Viewers today" href="/shop/visitors" nudge="Share your link" />
      <StatTile icon={Icons.time} value={s.pendingOrders ? formatNumber(s.pendingOrders) : null} label={s.pendingOrders === 1 ? "Order waiting" : "Orders waiting"} href="/shop/orders" nudge="None waiting" />
      <StatTile icon={Icons.promo} value={s.averageOrder !== null ? formatMoney(s.averageOrder) : null} label="Average sale" href="/shop/analytics" nudge="No sales yet" />
      <StatTile icon={Icons.products} value={s.products ? formatNumber(s.products) : null} label={s.products === 1 ? "Product listed" : "Products listed"} href="/shop/products" nudge="Add a product" />
    </div>
  );
}

function Ring({ done, total }: { done: number; total: number }) {
  const r = 20;
  const length = 2 * Math.PI * r;
  return (
    <span className="pk-ring" role="img" aria-label={`${done} of ${total} done`}>
      <svg viewBox="0 0 48 48" aria-hidden>
        <circle cx="24" cy="24" r={r} fill="none" stroke="var(--fill-muted)" strokeWidth="5" />
        <circle cx="24" cy="24" r={r} fill="none" stroke="var(--primary)" strokeWidth="5" strokeLinecap="round" strokeDasharray={`${(done / total) * length} ${length}`} transform="rotate(-90 24 24)" />
      </svg>
      <span>
        {done}/{total}
      </span>
    </span>
  );
}

/**
 * Finish your shop, from the same steps (and count) as the setup page. Phones:
 * the ring and the next step. Desktop: the ring and the whole checklist.
 * Hidden once every step is done.
 */
export function SetupCard({ setup, onStep, className }: { setup: ShopHomeData["setup"]; onStep: (step: SetupStep) => boolean; className?: string }) {
  if (setup.done >= setup.total) return null;
  const next = setup.steps.find((s) => !s.done);
  const open = (step: SetupStep) => (e: React.MouseEvent) => {
    if (onStep(step)) e.preventDefault();
  };
  return (
    <section className={cn("pk-home-card", className)} aria-labelledby="setup-title">
      {/* Phones: one row that goes to the next step. */}
      {next && (
        <Link href={next.href} onClick={open(next)} className="flex items-center gap-3 lg:hidden">
          <Ring done={setup.done} total={setup.total} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-body font-extrabold text-ink">Finish your shop</span>
            <span className="truncate text-caption text-ink-muted">Next: {next.label.toLowerCase()}</span>
          </span>
          <Icons.open className="pk-ico text-ink-muted" aria-hidden />
        </Link>
      )}
      <div className="hidden flex-col gap-3 lg:flex">
        <div className="flex items-center gap-3">
          <Ring done={setup.done} total={setup.total} />
          <span className="flex min-w-0 flex-col">
            <h2 id="setup-title" className="m-0 text-body font-extrabold text-ink">
              Finish your shop
            </h2>
            <span className="text-caption text-ink-muted">Buyers trust shops with every step done.</span>
          </span>
        </div>
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {setup.steps.map((step) =>
            step.done ? (
              <li key={step.key} className="flex items-center gap-2 px-1 py-1 text-body-sm text-ink-muted">
                <Icons.success className="pk-ico size-[18px] flex-none text-primary" aria-hidden />
                <s>{step.label}</s>
              </li>
            ) : (
              <li key={step.key}>
                <Link href={step.href} onClick={open(step)} className="pk-setup-row">
                  <Icons.time className="pk-ico size-[18px] flex-none" aria-hidden />
                  <span className="flex-1">{step.label}</span>
                  <Icons.open className="pk-ico size-4 text-ink-muted" aria-hidden />
                </Link>
              </li>
            ),
          )}
        </ul>
      </div>
    </section>
  );
}

/**
 * Trending in the market: what sells this week, by category, across at least
 * three shops (the server leaves out anything thinner).
 */
export function TrendingCard({ rows, market, className }: { rows: TrendRow[]; market: string | null; className?: string }) {
  if (!rows.length) return null;
  const top = rows[0].sold;
  return (
    <section className={cn("pk-home-card", className)} aria-labelledby="trending-title">
      <h2 id="trending-title" className="m-0 flex items-center gap-2 pb-2 text-body font-extrabold text-ink">
        <Icons.flame className="pk-flame" aria-hidden />
        Trending in {market ?? "your market"}
      </h2>
      <ul className="pk-rail-list">
        {rows.map((r) => {
          const Icon = categoryIcon(r.slug);
          return (
            <li key={r.slug}>
              <Link href={`/c/${r.slug}`} className="pk-rail-row">
                <span className="pk-tile">
                  <Icon aria-hidden />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <span className="truncate text-body-sm font-bold text-ink">
                    {r.name}
                    {r.mine && <span className="text-caption font-bold text-ink-brand"> · you sell this</span>}
                  </span>
                  <span className="pk-trend-bar">
                    <span style={{ width: `${Math.max(6, (r.sold / top) * 100)}%` }} />
                  </span>
                </span>
                <span className="flex flex-none flex-col items-end">
                  <span className="text-body-sm font-extrabold tabular-nums text-ink">{formatNumber(r.sold)} sold</span>
                  {r.change !== null && (
                    <span className={cn("text-caption font-bold tabular-nums", r.change >= 0 ? "text-success" : "text-danger")}>
                      {r.change >= 0 ? "+" : ""}
                      {r.change}%
                    </span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The post box: the prompt, then the kinds of post (and Post on desktop). */
export function ShopPostBox({ name, logo, market, onOpen }: { name: string; logo: string | null; market: string | null; onOpen: (kind: ComposeKind | "choose") => void }) {
  const kinds: { kind: ComposeKind; label: string; icon: ElementType }[] = [
    { kind: "arrival", label: "New arrival", icon: Icons.products },
    { kind: "promotion", label: "Promotion", icon: Icons.promo },
    { kind: "featured", label: "Featured", icon: Icons.featured },
    { kind: "post", label: "Photo", icon: Icons.photos },
  ];
  const types: ReactNode = (
    <>
      {kinds.map((k) => (
        <Button key={k.kind} size="sm" variant="secondary" icon={k.icon} onClick={() => onOpen(k.kind)} className="flex-none rounded-full">
          {k.label}
        </Button>
      ))}
      <Button variant="primary" onClick={() => onOpen("choose")} className="ml-auto hidden flex-none lg:inline-flex">
        Post
      </Button>
    </>
  );
  return (
    <div className="pk-shop-postbox">
      <Composer name={name} avatar={logo} isShop prompt={market ? `Share something new with ${market}…` : "Share something new…"} onOpen={() => onOpen("choose")} types={types} />
    </div>
  );
}

"use client";

import Image from "next/image";
import { useKept } from "@/lib/pageMemory";
import { cdnLoader } from "@/lib/cdnImage";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Icons } from "@/components/icons";
import { Banner, Button, Chip, ChipRow, EmptyState, IconButton, SheetOrDialog, ShellColumns, Skeleton, StatusPill, TextField, showToast } from "@/components/pk";
import { formatMoney, formatNumber, formatTime, shortOrderId } from "@/lib/format";
import { lusakaNow } from "@/lib/openingHours";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { ShopDesktopBar, Stat } from "./ShopHome";
import { CountField } from "./ShopProducts";
import { useOwnShop } from "./useOwnShop";

type PayKey = "cash" | "airtel_money" | "mtn_momo" | "zamtel_kwacha" | "mobile_money";
type RangeKey = "today" | "week" | "month" | "dates";
type Source = "all" | "orders" | "walk_in";

interface Entry {
  id: string;
  kind: "order" | "walk_in";
  at: string;
  item: string;
  quantity: number;
  paidWith: PayKey;
  amount: number;
  orderId: string | null;
  undoUntil: string | null;
}

interface Summary {
  total: number;
  count: number;
  cash: number;
  mobileMoney: number;
  orders: { total: number; count: number };
}

interface Book {
  today: string;
  month: { label: string; summary: Summary };
  from: string;
  to: string;
  entries: Entry[];
  summary: Summary;
}

const PAY_WORD: Record<PayKey, string> = { cash: "Cash", airtel_money: "Airtel Money", mtn_momo: "MTN MoMo", zamtel_kwacha: "Zamtel Kwacha", mobile_money: "Mobile money" };
const COUNTER: PayKey[] = ["cash", "airtel_money", "mtn_momo", "zamtel_kwacha"];

const atNoon = (key: string) => new Date(`${key}T12:00:00+02:00`);
const dayLabel = (key: string, today: string) => (key === today ? "Today" : atNoon(key).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lusaka" }).replace(",", ""));
const shortDay = (key: string) => atNoon(key).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lusaka" }).replace("Sept", "Sep");
const itemLine = (e: Entry) => (e.quantity > 1 ? `${e.item} × ${formatNumber(e.quantity)}` : e.item);

function rangeWords(range: RangeKey, book: Book | null, dates: { from: string; to: string } | null) {
  if (range === "today") return "today";
  if (range === "week") return "this week";
  if (range === "month") return book ? `in ${book.month.label}` : "this month";
  return dates ? (dates.from === dates.to ? `on ${shortDay(dates.from)}` : `${shortDay(dates.from)} to ${shortDay(dates.to)}`) : "";
}

function SourcePill({ e }: { e: Entry }) {
  return e.kind === "order" && e.orderId ? (
    <Link href={`/shop/orders/${e.orderId}`} className="relative after:absolute after:-inset-2 after:content-['']">
      <StatusPill tone="brand">Order {shortOrderId(e.orderId)}</StatusPill>
    </Link>
  ) : (
    <StatusPill>Walk-in</StatusPill>
  );
}

/* ------------------------------------------------------------ Walk-in sheet */

interface ProductRow {
  id: string;
  name: string;
  price: number;
  photo: string | null;
  kind: "product" | "service";
  stock: number;
  stockState: "in" | "low" | "out" | "uncounted" | "service";
  options: string[];
}

interface Version {
  id: string;
  label: string;
  stock: number;
}

function WalkInSheet({ onClose, onSaved }: { onClose: () => void; onSaved: (sale: { id: string; name: string; total: number }) => void }) {
  const [products, setProducts] = useState<ProductRow[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [picking, setPicking] = useState(true);
  const [query, setQuery] = useState("");
  const [product, setProduct] = useState<ProductRow | null>(null);
  const [other, setOther] = useState<string | null>(null);
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [version, setVersion] = useState<Version | null>(null);
  const [qty, setQty] = useState("1");
  const [total, setTotal] = useState("");
  const [totalTouched, setTotalTouched] = useState(false);
  const [pay, setPay] = useState<PayKey>("cash");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/shop/products", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("products"))))
      .then((d: { products: ProductRow[] }) => active && setProducts(d.products))
      .catch(() => active && setLoadFailed(true));
    return () => {
      active = false;
    };
  }, []);

  // Products with sizes or colours need the version: its stock is the one that moves.
  useEffect(() => {
    if (!product?.options.length) return;
    let active = true;
    fetch(`/api/shop/products/${product.id}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("product"))))
      .then((d: { product: { variants: Version[] } }) => active && setVersions(d.product.variants))
      .catch(() => active && setError("Couldn't load its sizes and colours. Try again."));
    return () => {
      active = false;
    };
  }, [product]);

  const n = Math.max(1, Number(qty) || 1);
  const counted = product && (product.stockState === "in" || product.stockState === "low" || product.stockState === "out");
  const have = version ? version.stock : product?.stock ?? 0;
  const shownTotal = totalTouched ? total : product ? String(product.price * n) : total;
  const needsVersion = Boolean(product?.options.length);
  const ready = (product || (other ?? "").trim().length >= 2) && (!needsVersion || version) && shownTotal !== "" && Number(shownTotal) >= 0;

  const choose = (p: ProductRow | null) => {
    setProduct(p);
    setOther(p ? null : "");
    setVersions(null);
    setVersion(null);
    setTotalTouched(false);
    setTotal("");
    setError(null);
    setPicking(false);
  };

  const save = async () => {
    if (!ready || saving) return;
    setSaving(true);
    setError(null);
    const r = await fetch("/api/shop/sales", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ productId: product?.id ?? null, variantId: version?.id ?? null, name: product ? null : other, quantity: n, total: Number(shownTotal), payment: pay }),
    }).catch(() => null);
    const d = (await r?.json().catch(() => null)) as { id?: string; error?: string } | null;
    setSaving(false);
    if (r?.ok && d?.id) {
      onSaved({ id: d.id, name: product ? (version ? `${product.name} · ${version.label}` : product.name) : (other ?? "").trim(), total: Number(shownTotal) });
      return;
    }
    setError(d?.error ?? "Couldn't save the sale. Check your connection and try again.");
  };

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (products ?? []).filter((p) => !q || p.name.toLowerCase().includes(q));
  }, [products, query]);

  let body;
  if (picking) {
    body = (
      <div className="flex flex-col gap-3">
        <TextField label="Find a product" placeholder="Search your products" value={query} onChange={(e) => setQuery(e.target.value)} prefix={<Icons.search className="pk-ico-sm" aria-hidden />} />
        {loadFailed ? (
          <Banner tone="danger" title="Your products didn't load">Close this and try again.</Banner>
        ) : !products ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading your products">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-14 rounded-[var(--radius-md)]" />
            ))}
          </div>
        ) : (
          <ul className="m-0 flex max-h-[45dvh] list-none flex-col overflow-y-auto p-0">
            {shown.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => choose(p)} className="flex min-h-14 w-full items-center gap-3 rounded-[var(--radius-md)] px-2 py-2 text-left hover:bg-fill-hover">
                  <span className="grid size-10 flex-none place-items-center overflow-hidden rounded-[var(--radius-sm)] bg-fill-muted">
                    {p.photo ? <Image src={p.photo} loader={cdnLoader(p.photo)} alt="" width={40} height={40} className="size-full object-cover" /> : <Icons.photos className="pk-ico text-ink-muted" aria-hidden />}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-body text-ink">{p.name}</span>
                    <span className="text-caption text-ink-muted">
                      {formatMoney(p.price)}
                      {p.stockState === "out" ? " · Sold out" : p.stockState === "in" || p.stockState === "low" ? ` · ${formatNumber(p.stock)} in stock` : ""}
                    </span>
                  </span>
                </button>
              </li>
            ))}
            <li>
              <button type="button" onClick={() => choose(null)} className="flex min-h-14 w-full items-center gap-3 rounded-[var(--radius-md)] px-2 py-2 text-left hover:bg-fill-hover">
                <span className="grid size-10 flex-none place-items-center rounded-[var(--radius-sm)] bg-fill-muted">
                  <Icons.add className="pk-ico text-ink" aria-hidden />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-body text-ink">Something else</span>
                  <span className="text-caption text-ink-muted">Not one of your products. No stock changes.</span>
                </span>
              </button>
            </li>
          </ul>
        )}
      </div>
    );
  } else {
    body = (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          {product && <span className="pk-label">What did you sell?</span>}
          {product ? (
            <div className="flex items-center gap-3 rounded-[var(--radius-md)] bg-fill-muted p-2">
              <span className="grid size-12 flex-none place-items-center overflow-hidden rounded-[var(--radius-sm)] bg-surface">
                {product.photo ? <Image src={product.photo} loader={cdnLoader(product.photo)} alt="" width={48} height={48} className="size-full object-cover" /> : <Icons.photos className="pk-ico text-ink-muted" aria-hidden />}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-body font-medium text-ink">{product.name}</span>
                <span className="text-caption text-ink-muted">
                  {formatMoney(product.price)} each{counted ? ` · ${formatNumber(have)} in stock` : ""}
                </span>
              </span>
              <Button size="sm" variant="ghost" onClick={() => setPicking(true)}>
                Change
              </Button>
            </div>
          ) : (
            <div className="flex items-end gap-2">
              <TextField label="What did you sell?" className="flex-1" placeholder="ID card lamination" maxLength={120} value={other ?? ""} onChange={(e) => setOther(e.target.value)} autoFocus />
              <Button size="sm" variant="ghost" onClick={() => setPicking(true)} className="mb-1">
                Change
              </Button>
            </div>
          )}
        </div>

        {needsVersion && (
          <div className="flex flex-col gap-2">
            <span className="pk-label" id="version-label">
              Which one?
            </span>
            {!versions ? (
              <Skeleton className="h-11 rounded-full" />
            ) : (
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="version-label">
                {versions.map((v) => (
                  <button key={v.id} type="button" role="radio" aria-checked={version?.id === v.id} className="pk-chip min-h-11" onClick={() => setVersion(v)}>
                    {v.label}
                    {counted && <span className="text-ink-muted"> · {v.stock}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex items-start gap-3">
          <div className="flex-none">
            <CountField id="walkin-qty" label="How many?" value={String(n)} onChange={(v) => setQty(String(Math.max(1, Number(v) || 1)))} />
          </div>
          <TextField
            label="Total"
            className="min-w-0 flex-1"
            inputMode="decimal"
            prefix="K"
            value={shownTotal}
            onChange={(e) => {
              setTotalTouched(true);
              setTotal(e.target.value.replace(/[^0-9.]/g, ""));
            }}
          />
        </div>

        <div className="flex flex-col gap-2">
          <span className="pk-label" id="pay-label">
            Paid by
          </span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="pay-label">
            {COUNTER.map((k) => (
              <button key={k} type="button" role="radio" aria-checked={pay === k} className="pk-chip min-h-11" onClick={() => setPay(k)}>
                {PAY_WORD[k]}
              </button>
            ))}
          </div>
        </div>

        {counted && version === null && needsVersion ? null : counted && have < n ? (
          <Banner tone="warning" title={have ? `Only ${formatNumber(have)} in stock` : "Sold out here"}>
            Update the stock first if you have more.
          </Banner>
        ) : (
          <p className="m-0 text-caption text-ink-muted">{counted ? `Stock goes down by ${formatNumber(n)}. ` : ""}You can undo for 10 minutes.</p>
        )}
        {error && <Banner tone="danger" title={error} />}
      </div>
    );
  }

  return (
    <SheetOrDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Record a walk-in sale"
      footer={
        picking ? undefined : (
          <Button variant="primary" block onClick={() => void save()} disabled={!ready || saving || Boolean(counted && have < n)} loading={saving}>
            Save sale
          </Button>
        )
      }
    >
      {body}
    </SheetOrDialog>
  );
}

/* ------------------------------------------------------------- Dates sheet */

function DatesSheet({ initial, today, onClose, onPick }: { initial: { from: string; to: string } | null; today: string; onClose: () => void; onPick: (d: { from: string; to: string }) => void }) {
  const [from, setFrom] = useState(initial?.from ?? `${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(initial?.to ?? today);
  const bad = !from || !to || from > to;
  return (
    <SheetOrDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Pick dates"
      footer={
        <Button variant="primary" block disabled={bad} onClick={() => onPick({ from, to })}>
          Show these sales
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <TextField label="From" type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} />
        <TextField label="To" type="date" value={to} max={today} min={from} onChange={(e) => setTo(e.target.value)} error={from && to && from > to ? "Pick a day on or after the first one" : null} />
      </div>
    </SheetOrDialog>
  );
}

/* ---------------------------------------------------------------- The page */

/** The sales book (Phase 5e): every sale, from Pakalale orders and walk-ins, and recording a walk-in. */
export function SalesBook() {
  const user = useAuthStore((s) => s.user);
  const shop = useOwnShop(user?.id);
  const [range, setRange] = useKept<RangeKey>("sales:range", "today");
  const [dates, setDates] = useKept<{ from: string; to: string } | null>("sales:dates", null);
  const [source, setSource] = useKept<Source>("sales:source", "all");
  const [attempt, setAttempt] = useState(0);
  const [recording, setRecording] = useState(false);
  const [pickingDates, setPickingDates] = useState(false);

  const params = useMemo(() => {
    const q = new URLSearchParams({ range, source });
    if (range === "dates" && dates) {
      q.set("from", dates.from);
      q.set("to", dates.to);
    }
    return q.toString();
  }, [range, dates, source]);
  const [book, setBook, loaded] = useKept<Book | null>(`sales:${params}`, null, { carry: true });
  const [state, setState] = useState<"loading" | "ready" | "error" | "none">(book ? "ready" : "loading");

  useEffect(() => {
    let active = true;
    fetch(`/api/shop/sales?${params}`, { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 404) return "none" as const;
        if (!r.ok) throw new Error("sales");
        return (await r.json()) as Book;
      })
      .then((d) => {
        if (!active) return;
        if (d === "none") return setState("none");
        setBook(d);
        setState("ready");
      })
      .catch(() => active && setState((s) => (s === "ready" ? s : "error")));
    return () => {
      active = false;
    };
  }, [params, attempt, setBook]);
  const reload = useCallback(() => setAttempt((x) => x + 1), []);

  const undo = useCallback(
    async (id: string) => {
      const r = await fetch(`/api/shop/sales/${id}`, { method: "DELETE" }).catch(() => null);
      const d = (await r?.json().catch(() => null)) as { error?: string } | null;
      showToast(r?.ok ? "Sale undone. The stock is back." : (d?.error ?? "Couldn't undo it. Try again."));
      // Gone from the list at once; the reload behind it brings the totals.
      if (r?.ok) setBook((b) => (b ? { ...b, entries: b.entries.filter((e) => e.id !== id) } : b));
      reload();
    },
    [reload, setBook],
  );

  const saved = (sale: { id: string; name: string; total: number }) => {
    setRecording(false);
    // Recording always lands on today, where the new sale shows.
    if (range !== "today" && range !== "week" && range !== "month") setRange("today");
    reload();
    showToast(`${sale.name}, ${formatMoney(sale.total)} saved`, { action: { label: "Undo", onClick: () => void undo(sale.id) } });
  };

  const today = book?.today ?? lusakaNow().date;
  const words = rangeWords(range, book, dates);
  const csv = `/api/shop/sales?${params}&format=csv`;
  const month = book?.month;

  // Group by Lusaka day for the phone list.
  const days = useMemo(() => {
    const out: { key: string; total: number; entries: Entry[] }[] = [];
    for (const e of book?.entries ?? []) {
      const key = lusakaNow(new Date(e.at)).date;
      let day = out.find((d) => d.key === key);
      if (!day) out.push((day = { key, total: 0, entries: [] }));
      day.total += e.amount;
      day.entries.push(e);
    }
    return out;
  }, [book]);

  const rangeChips = (
    <ChipRow label="Which sales">
      {(["today", "week", "month"] as const).map((k) => (
        <Chip key={k} selected={range === k} onClick={() => setRange(k)}>
          {k === "today" ? "Today" : k === "week" ? "This week" : (month?.label ?? "This month")}
        </Chip>
      ))}
      <Chip selected={range === "dates"} onClick={() => setPickingDates(true)}>
        {range === "dates" && dates ? (dates.from === dates.to ? shortDay(dates.from) : `${shortDay(dates.from)} to ${shortDay(dates.to)}`) : "Pick dates"}
      </Chip>
    </ChipRow>
  );

  const loadingList = (
    <div className="flex flex-col gap-2 px-4 lg:px-0" aria-busy="true" aria-label="Loading sales">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-16 rounded-[var(--radius-md)]" />
      ))}
    </div>
  );
  const empty = (
    <EmptyState icon={Icons.salesBook} title={`No sales ${words}`}>
      Walk-in sales you record and collected Pakalale orders show here.
    </EmptyState>
  );
  const stale = !loaded;

  if (state === "none") {
    return (
      <>
        <header className="pk-topbar pk-topbar-back pk-shell-mobile-only">
          <IconButton icon={Icons.back} label="Back to My shop" href="/shop/my-shop" />
          <h1 className="pk-topbar-title">Sales book</h1>
        </header>
        <ShopDesktopBar shop={shop} />
        <ShellColumns className="lg:pt-6">
          <EmptyState icon={Icons.shop} title="Open your shop" action={<Button variant="primary" href="/shop/open">Open my shop</Button>}>
            Your sales book starts with your first sale.
          </EmptyState>
        </ShellColumns>
      </>
    );
  }

  const errorBanner = (
    <div className="px-4 lg:px-0">
      <Banner tone="danger" title="Your sales book didn't load" actions={<Button size="sm" onClick={() => { setState("loading"); reload(); }}>Try again</Button>}>
        Check your connection, then try again.
      </Banner>
    </div>
  );

  return (
    <>
      {/* ---------- Phone ---------- */}
      <header className="pk-topbar pk-topbar-back pk-shell-mobile-only">
        <IconButton icon={Icons.back} label="Back to My shop" href="/shop/my-shop" />
        <h1 className="pk-topbar-title">Sales book</h1>
        {book && book.entries.length > 0 && <IconButton icon={Download} label={`Download sales ${words}`} href={csv} />}
      </header>
      <div className="flex flex-col gap-3 pb-28 pt-3 lg:hidden">
        <div className="px-4">
          {month ? (
            <section className="flex flex-col gap-1 rounded-[var(--radius-lg)] border border-line bg-surface p-4" aria-label={`${month.label} so far`}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-body-sm text-ink-muted">{month.label} so far</span>
                <span className="text-caption text-ink-muted">
                  {formatNumber(month.summary.count)} {month.summary.count === 1 ? "sale" : "sales"}
                </span>
              </div>
              <span className="text-stat text-ink">{formatMoney(month.summary.total)}</span>
              <dl className="m-0 mt-1 flex flex-col gap-1 text-body-sm">
                {[
                  ["Cash", month.summary.cash],
                  ["Mobile money", month.summary.mobileMoney],
                  ["From Pakalale orders", month.summary.orders.total],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <dt className="text-ink-muted">{k}</dt>
                    <dd className="m-0 font-medium text-ink">{formatMoney(v as number)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : state === "error" ? null : (
            <Skeleton className="h-[150px] rounded-[var(--radius-lg)]" />
          )}
        </div>
        <div className="px-4">{rangeChips}</div>
        {state === "error" ? (
          errorBanner
        ) : !book ? (
          loadingList
        ) : book.entries.length === 0 ? (
          empty
        ) : (
          <div className={cn("flex flex-col gap-3 transition-opacity", stale && "opacity-60")}>
            {days.map((d) => (
              <section key={d.key} aria-label={dayLabel(d.key, today)}>
                <h2 className="m-0 px-4 pb-2 text-body-sm font-semibold text-ink-muted">
                  {dayLabel(d.key, today)} · {formatMoney(d.total)}
                </h2>
                <ul className="m-0 list-none border-y border-line bg-surface p-0">
                  {d.entries.map((e, i) => (
                    <li key={e.id} className={cn("flex items-center gap-3 px-4 py-3", i > 0 && "border-t border-line")}>
                      <span className="w-11 flex-none text-body-sm text-ink-muted">{formatTime(e.at)}</span>
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="text-body text-ink [overflow-wrap:anywhere]">{itemLine(e)}</span>
                        <span className="flex flex-wrap items-center gap-2 text-caption text-ink-muted">
                          {PAY_WORD[e.paidWith]}
                          <SourcePill e={e} />
                        </span>
                      </span>
                      <span className="flex flex-none flex-col items-end gap-1">
                        <span className="text-body font-semibold text-ink">{formatMoney(e.amount)}</span>
                        {e.undoUntil && (
                          <button type="button" onClick={() => void undo(e.id)} className="relative text-caption font-semibold text-ink-brand after:absolute after:-inset-3 after:content-['']">
                            Undo
                          </button>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
      <div className="fixed inset-x-0 bottom-0 z-[var(--z-nav)] border-t border-line bg-surface px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 lg:hidden">
        <Button variant="primary" icon={Icons.add} block onClick={() => setRecording(true)} disabled={state !== "ready"}>
          Record a walk-in sale
        </Button>
      </div>

      {/* ---------- Desktop ---------- */}
      <ShopDesktopBar shop={shop} />
      <ShellColumns wide className="hidden lg:block lg:pt-6">
        <div className="flex flex-col gap-4 pb-8">
          <div className="flex items-end justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h1 className="m-0 text-headline text-ink">Sales book</h1>
              <p className="m-0 text-body-sm text-ink-muted">Every sale, from Pakalale orders and walk-ins</p>
            </div>
            <div className="flex gap-3">
              {book && book.entries.length > 0 && (
                <Button icon={Download} href={csv}>
                  Download
                </Button>
              )}
              <Button variant="primary" icon={Icons.add} onClick={() => setRecording(true)} disabled={state !== "ready"}>
                Record a walk-in sale
              </Button>
            </div>
          </div>
          {month ? (
            <div className="grid grid-cols-4 gap-3">
              <Stat label={`${month.label} so far`} value={formatMoney(month.summary.total)} sub={`${formatNumber(month.summary.count)} ${month.summary.count === 1 ? "sale" : "sales"}`} />
              <Stat label="Cash" value={formatMoney(month.summary.cash)} sub=" " />
              <Stat label="Mobile money" value={formatMoney(month.summary.mobileMoney)} sub=" " />
              <Stat label="From Pakalale orders" value={formatMoney(month.summary.orders.total)} sub={`${formatNumber(month.summary.orders.count)} ${month.summary.orders.count === 1 ? "order" : "orders"}`} href="/shop/orders" />
            </div>
          ) : state === "error" ? null : (
            <div className="grid grid-cols-4 gap-3">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-[88px] rounded-[var(--radius-lg)]" />
              ))}
            </div>
          )}
          <div className="flex items-center justify-between gap-4">
            {rangeChips}
            <ChipRow label="Where the sales came from" className="flex-none">
              {(
                [
                  ["all", "All"],
                  ["orders", "Orders"],
                  ["walk_in", "Walk-in"],
                ] as const
              ).map(([k, label]) => (
                <Chip key={k} selected={source === k} onClick={() => setSource(k)}>
                  {label}
                </Chip>
              ))}
            </ChipRow>
          </div>
          {state === "error" ? (
            errorBanner
          ) : !book ? (
            loadingList
          ) : book.entries.length === 0 ? (
            empty
          ) : (
            <div className={cn("overflow-hidden rounded-[var(--radius-lg)] border border-line bg-surface transition-opacity", stale && "opacity-60")}>
              <table className="w-full border-collapse text-body-sm">
                <thead className="bg-fill-muted text-left text-ink-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">When</th>
                    <th className="px-4 py-3 font-medium">Item</th>
                    <th className="px-4 py-3 text-right font-medium">Qty</th>
                    <th className="px-4 py-3 font-medium">Paid by</th>
                    <th className="px-4 py-3 font-medium">Source</th>
                    <th className="px-4 py-3 text-right font-medium">Amount</th>
                    <th className="w-20 px-4 py-3">
                      <span className="sr-only">Undo</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {book.entries.map((e) => (
                    <tr key={e.id} className="border-t border-line">
                      <td className="whitespace-nowrap px-4 py-3 text-ink">
                        {dayLabel(lusakaNow(new Date(e.at)).date, today)}, {formatTime(e.at)}
                      </td>
                      <td className="px-4 py-3 text-ink">{e.item}</td>
                      <td className="px-4 py-3 text-right text-ink">{formatNumber(e.quantity)}</td>
                      <td className="px-4 py-3 text-ink">{PAY_WORD[e.paidWith]}</td>
                      <td className="px-4 py-3">
                        <SourcePill e={e} />
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-ink">{formatMoney(e.amount)}</td>
                      <td className="px-4 py-3 text-right">
                        {e.undoUntil && (
                          <button type="button" onClick={() => void undo(e.id)} className="relative font-semibold text-ink-brand after:absolute after:-inset-3 after:content-['']">
                            Undo
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-fill-muted">
                  <tr className="border-t border-line">
                    <td colSpan={5} className="px-4 py-3 font-semibold text-ink">
                      {formatNumber(book.summary.count)} {book.summary.count === 1 ? "sale" : "sales"} {words}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-ink">{formatMoney(book.summary.total)}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      </ShellColumns>

      {recording && <WalkInSheet onClose={() => setRecording(false)} onSaved={saved} />}
      {pickingDates && (
        <DatesSheet
          initial={dates}
          today={today}
          onClose={() => setPickingDates(false)}
          onPick={(d) => {
            setDates(d);
            setRange("dates");
            setPickingDates(false);
          }}
        />
      )}
    </>
  );
}

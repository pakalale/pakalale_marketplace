"use client";

import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useKept } from "@/lib/pageMemory";
import ProductReviewsDialog from "@/components/ProductReviewsDialog";
import { Icons } from "@/components/icons";
import {
  Banner,
  Button,
  Chip,
  ChipRow,
  Dialog,
  EmptyState,
  IconButton,
  ListRowSkeleton,
  Menu,
  Picture,
  SearchField,
  ShellColumns,
  Skeleton,
  StatusPill,
  showToast,
  type MenuAction,
} from "@/components/pk";
import { formatMoney, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { ShopDesktopBar } from "./ShopHome";
import { useOwnShop } from "./useOwnShop";

export type StockState = "in" | "low" | "out" | "uncounted" | "service";

export interface ProductRow {
  id: string;
  slug: string | null;
  name: string;
  price: number;
  oldPrice: number | null;
  photo: string | null;
  kind: "product" | "service";
  serviceMode: "booking" | "walk_in" | null;
  stock: number;
  stockState: StockState;
  visible: boolean;
  soldIn30: number;
  options: string[];
  reviews: number;
  rating: number | null;
  onPromo: boolean;
}

interface ListData {
  shop: { id: string; name: string };
  products: ProductRow[];
  counts: { all: number; low: number; out: number; hidden: number; promo: number };
}

type Filter = "all" | "low" | "out" | "hidden" | "promo";

/** The stock line, as the design shows it: a coloured dot and a few words. */
export function StockLine({ p, className }: { p: Pick<ProductRow, "stockState" | "stock" | "serviceMode" | "visible">; className?: string }) {
  const [tone, label] =
    p.stockState === "service"
      ? ["in", p.serviceMode === "walk_in" ? "Walk-in service" : "Book a date"]
      : p.stockState === "uncounted"
        ? ["in", "In stock"]
        : p.stockState === "out"
          ? ["out", "Sold out"]
          : p.stockState === "low"
            ? ["low", `Only ${formatNumber(p.stock)} left`]
            : ["in", `${formatNumber(p.stock)} in stock`];
  return <span className={cn("pk-stock", `pk-stock-${tone}`, className)}>{label}</span>;
}

  const matches = (p: ProductRow, f: Filter) => (f === "all" ? true : f === "hidden" ? !p.visible : f === "promo" ? Boolean(p.onPromo) : p.stockState === f);

export function ShopProducts() {
  const router = useRouter();
  const params = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const shop = useOwnShop(user?.id);
  const [data, setData] = useKept<ListData | null>("shop-products", null);
  const [state, setState] = useState<"loading" | "ready" | "error" | "none">(data ? "ready" : "loading");
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState(params.get("search") ?? "");
  const [filter, setFilter] = useKept<Filter>("shop-products:filter", "all");
  const [stockFor, setStockFor] = useState<ProductRow | null>(null);
  const [deleting, setDeleting] = useState<ProductRow | null>(null);
  const [reviewsFor, setReviewsFor] = useState<ProductRow | null>(null);

  // A search from the desktop bar arrives as ?search=; follow it when it changes.
  const asked = params.get("search") ?? "";
  const [seenAsked, setSeenAsked] = useState(asked);
  if (asked !== seenAsked) {
    setSeenAsked(asked);
    setQuery(asked);
  }

  useEffect(() => {
    let active = true;
    fetch("/api/shop/products")
      .then(async (r) => {
        if (r.status === 404) return "none" as const;
        if (!r.ok) throw new Error("products");
        return (await r.json()) as ListData;
      })
      .then((d) => {
        if (!active) return;
        if (d === "none") setState("none");
        else {
          // Normalise counts so a stale cache (without `promo`) never shows NaN.
          const counts = d.counts ?? { all: 0, low: 0, out: 0, hidden: 0, promo: 0 };
          const products = (d.products ?? []).map((p) => ({ ...p, onPromo: Boolean(p.onPromo) }));
          setData({ ...d, products, counts: { ...counts, promo: products.filter((p) => p.onPromo).length } });
          setState("ready");
        }
      })
      .catch(() => active && setState((s) => (s === "ready" ? s : "error")));
    return () => {
      active = false;
    };
  }, [attempt, setData]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  const patchRow = (id: string, change: Partial<ProductRow>) =>
    setData((d) => {
      if (!d) return d;
      const products = d.products.map((p) => (p.id === id ? { ...p, ...change } : p));
      return {
        ...d,
        products,
        counts: { all: products.length, low: products.filter((p) => p.stockState === "low").length, out: products.filter((p) => p.stockState === "out").length, hidden: products.filter((p) => !p.visible).length, promo: products.filter((p) => Boolean(p.onPromo)).length },
      };
    });

  const setVisible = async (p: ProductRow, visible: boolean) => {
    patchRow(p.id, { visible });
    const r = await fetch(`/api/shop/products/${p.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ visible }) }).catch(() => null);
    if (!r?.ok) {
      patchRow(p.id, { visible: !visible });
      showToast("Couldn't change it. Try again.");
      return;
    }
    showToast(visible ? `${p.name} is back in your shop` : `${p.name} is hidden. Customers can't see it.`);
  };

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.products ?? []).filter((p) => matches(p, filter) && (!q || p.name.toLowerCase().includes(q)));
  }, [data, filter, query]);

  const menuFor = (p: ProductRow): MenuAction[] => [
    { label: "Edit", icon: Icons.edit, onSelect: () => router.push(`/shop/products/${p.id}`) },
    ...(p.stockState !== "service" && p.stockState !== "uncounted" && !p.options.length ? [{ label: "Change stock", icon: Icons.products, onSelect: () => setStockFor(p) }] : []),
    { label: p.visible ? "Hide from my shop" : "Show in my shop", icon: p.visible ? EyeOff : Eye, onSelect: () => void setVisible(p, !p.visible) },
    ...(p.slug && p.visible ? [{ label: "View in shop", icon: Icons.shop, onSelect: () => router.push(`/p/${p.slug}`) }] : []),
    ...(p.reviews > 0 ? [{ label: `Reviews (${formatNumber(p.reviews)})`, icon: Icons.rating, onSelect: () => setReviewsFor(p) }] : []),
    { label: "Delete", icon: Icons.delete, danger: true, onSelect: () => setDeleting(p) },
  ];

  const counts = data?.counts;
  const total = counts?.all ?? 0;
  const addHref = "/shop/products/new";

  const phoneBar = (
    <header className="pk-topbar pk-shell-mobile-only justify-between">
      <h1 className="m-0 text-title font-semibold text-ink">Products</h1>
      {state !== "none" && total > 0 && (
        <Button variant="primary" size="sm" icon={Icons.add} href={addHref}>
          Add
        </Button>
      )}
    </header>
  );

  const filters = counts && total > 0 && (
    <ChipRow label="Show" className="px-4 sm:px-0">
      {(
        [
          ["all", "All", counts.all],
          ["promo", "On promo", counts?.promo ?? 0],
          ["low", "Low stock", counts.low],
          ["out", "Sold out", counts.out],
          ["hidden", "Hidden", counts.hidden],
        ] as const
      ).map(([key, label, n]) => (
        <Chip key={key} selected={filter === key} onClick={() => setFilter(key)}>
          {label} ({formatNumber(n)})
        </Chip>
      ))}
    </ChipRow>
  );

  let body;
  if (state === "loading") {
    body = (
      <div aria-busy="true" aria-label="Loading your products">
        <div className="sm:hidden">{Array.from({ length: 6 }, (_, i) => <ListRowSkeleton key={i} />)}</div>
        <Skeleton className="hidden h-[420px] rounded-[var(--radius-lg)] sm:block" />
      </div>
    );
  } else if (state === "error") {
    body = (
      <Banner tone="danger" title="Your products didn't load" className="mx-4 sm:mx-0" actions={<Button size="sm" onClick={() => { setState("loading"); reload(); }}>Try again</Button>}>
        Check your connection, then try again.
      </Banner>
    );
  } else if (state === "none") {
    body = (
      <EmptyState icon={Icons.shop} title="Open your shop first" action={<Button variant="primary" href="/shop/open">Open my shop</Button>}>
        Add your shop&rsquo;s name and market, then add products.
      </EmptyState>
    );
  } else if (total === 0) {
    body = (
      <div className="flex flex-col gap-6 px-4 sm:px-0">
        <EmptyState icon={Icons.products} title="Add your first product" action={<Button variant="primary" icon={Icons.add} href={addHref}>Add a product</Button>}>
          Products show in your shop, in search and in the feed. A clear photo and a price are enough to start.
        </EmptyState>
        <PhotoTips className="mx-auto w-full max-w-[560px]" />
      </div>
    );
  } else if (shown.length === 0) {
    body = (
      <EmptyState icon={Icons.search} title={query ? "No products found" : "Nothing here"} action={<Button onClick={() => { setQuery(""); setFilter("all"); }}>Show all products</Button>}>
                  {query ? `Nothing matches “${query.trim()}”${filter !== "all" ? " in this list" : ""}.` : filter === "hidden" ? "Every product is in your shop." : filter === "out" ? "Nothing is sold out." : filter === "promo" ? "No product is on promotion." : "No product is running low."}
      </EmptyState>
    );
  } else {
    body = (
      <>
        {/* Phones and tablets: a list; each row opens the product. */}
        <ul className="m-0 list-none p-0 lg:hidden" aria-label="Your products">
          {shown.map((p) => (
            <li key={p.id} className="flex items-center gap-1 border-b border-line pr-2 sm:rounded-none">
              <Link href={`/shop/products/${p.id}`} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 hover:bg-fill-hover">
                <Picture src={p.photo} alt="" sizes="56px" className={cn("size-14 flex-none rounded-[var(--radius-md)]", !p.visible && "opacity-50")} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-body font-medium text-ink">{p.name}</span>
                  <span className="flex flex-wrap items-center gap-x-2 text-body-sm">
                    <span className="font-semibold text-ink">{formatMoney(p.price)}</span>
                    {p.visible ? <StockLine p={p} /> : <span className="text-ink-muted">Customers can&rsquo;t see it</span>}
                  </span>
                </span>
              </Link>
              <Menu trigger={<IconButton icon={Icons.more} label={`More for ${p.name}`} />} items={menuFor(p)} />
            </li>
          ))}
        </ul>

        {/* Desktop: the table. */}
        <div className="hidden overflow-x-auto rounded-[var(--radius-lg)] border border-line bg-surface lg:block">
          <table className="pk-table w-full">
            <caption className="sr-only">Your products</caption>
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col" className="text-right">Price</th>
                <th scope="col">Stock</th>
                <th scope="col" className="text-right">Sold, 30 days</th>
                <th scope="col">In shop</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/shop/products/${p.id}`} className="flex min-w-0 items-center gap-3 font-medium text-ink hover:underline">
                      <Picture src={p.photo} alt="" sizes="44px" className={cn("size-11 flex-none rounded-[var(--radius-sm)]", !p.visible && "opacity-50")} />
                      <span className="line-clamp-2">{p.name}</span>
                    </Link>
                  </td>
                  <td className="pk-num text-right">{formatMoney(p.price)}</td>
                  <td>
                    {p.visible ? (
                      <StockLine p={p} />
                    ) : (
                      <StatusPill tone="neutral" icon={EyeOff}>
                        Hidden
                      </StatusPill>
                    )}
                  </td>
                  <td className="pk-num text-right">{formatNumber(p.soldIn30)}</td>
                  <td>
                    <input
                      type="checkbox"
                      role="switch"
                      className="pk-switch"
                      checked={p.visible}
                      aria-label={`Show ${p.name} in my shop`}
                      onChange={(e) => void setVisible(p, e.target.checked)}
                    />
                  </td>
                  <td>
                    <div className="flex items-center justify-end">
                      <IconButton icon={Icons.edit} label={`Edit ${p.name}`} href={`/shop/products/${p.id}`} />
                      <Menu trigger={<IconButton icon={Icons.more} label={`More for ${p.name}`} />} items={menuFor(p).filter((a) => a.label !== "Edit")} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  }

  return (
    <>
      {phoneBar}
      <ShopDesktopBar shop={shop} />
      <ShellColumns wide className="lg:pt-6">
        <div className="flex flex-col gap-3 pb-8 pt-3 sm:px-4 lg:gap-4 lg:px-0 lg:pt-0">
          <div className="hidden items-start justify-between gap-4 lg:flex">
            <div className="flex flex-col gap-1">
              <h1 className="m-0 text-headline text-ink">Products</h1>
              {counts && total > 0 && (
                <p className="m-0 text-body-sm text-ink-muted">
                  {formatNumber(total)} {total === 1 ? "product" : "products"}
                  {counts.hidden > 0 ? ` · ${formatNumber(counts.hidden)} hidden` : ""}
                </p>
              )}
            </div>
            {state === "ready" && total > 0 && (
              <Button variant="primary" icon={Icons.add} href={addHref}>
                Add product
              </Button>
            )}
          </div>

          {state === "ready" && total > 0 && (
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
              <SearchField
                label="Search your products"
                placeholder="Search your products"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="mx-4 sm:mx-0 lg:w-[320px] lg:flex-none"
              />
              {filters}
            </div>
          )}

          {body}
        </div>
      </ShellColumns>

      {stockFor && (
        <StockDialog
          product={stockFor}
          onClose={() => setStockFor(null)}
          onSaved={(stock) => {
            patchRow(stockFor.id, { stock, stockState: stock <= 0 ? "out" : stock <= 5 ? "low" : "in" });
            setStockFor(null);
          }}
        />
      )}
      {deleting && (
        <DeleteDialog
          product={deleting}
          onClose={() => setDeleting(null)}
          onHide={() => {
            void setVisible(deleting, false);
            setDeleting(null);
          }}
          onDeleted={() => {
            setData((d) => (d ? { ...d, products: d.products.filter((p) => p.id !== deleting.id), counts: { ...d.counts, all: d.counts.all - 1 } } : d));
            showToast(`${deleting.name} is deleted`);
            setDeleting(null);
            reload();
          }}
        />
      )}
      {reviewsFor && (
        <ProductReviewsDialog productId={reviewsFor.id} productName={reviewsFor.name} open onOpenChange={(o) => !o && setReviewsFor(null)} profileBase="/shop/profile" />
      )}
    </>
  );
}

export function PhotoTips({ className }: { className?: string }) {
  return (
    <section className={cn("rounded-[var(--radius-lg)] border border-line bg-surface p-4", className)} aria-labelledby="photo-tips">
      <h2 id="photo-tips" className="m-0 mb-2 text-body font-semibold text-ink">
        Tips for good photos
      </h2>
      <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-body-sm text-ink-muted">
        <li>Daylight, near a window or outside</li>
        <li>Plain background, whole item in view</li>
        <li>One photo per angle, up to 6</li>
      </ul>
    </section>
  );
}

function StockDialog({ product, onClose, onSaved }: { product: ProductRow; onClose: () => void; onSaved: (stock: number) => void }) {
  const [value, setValue] = useState(String(product.stock));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = Number(value);
  const valid = value !== "" && Number.isInteger(n) && n >= 0;
  const save = async () => {
    if (!valid) return;
    setSaving(true);
    setError(null);
    const r = await fetch(`/api/shop/products/${product.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ stock: n }) }).catch(() => null);
    setSaving(false);
    if (!r?.ok) {
      const d = await r?.json().catch(() => null);
      setError(d?.error ?? "Couldn't save. Try again.");
      return;
    }
    showToast(`${product.name}: ${formatNumber(n)} in stock`);
    onSaved(n);
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Change stock"
      description={product.name}
      actions={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="brand" loading={saving} disabled={!valid} onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <CountField id="stock-count" label="How many do you have?" value={value} onChange={setValue} />
        {error && (
          <p className="pk-help pk-help-error m-0" role="alert">
            <Icons.error className="pk-ico-sm" aria-hidden />
            <span>{error}</span>
          </p>
        )}
      </form>
    </Dialog>
  );
}

/** − 8 +: a count the shop can type or step. */
export function CountField({ id, label, value, onChange, help, hideLabel, readOnly }: { id: string; label: string; value: string; onChange: (v: string) => void; help?: string; hideLabel?: boolean; readOnly?: boolean }) {
  const n = Number(value) || 0;
  // A total made of other counts (each colour's): tapping it opens where they're changed.
  if (readOnly) {
    return (
      <div className="pk-field">
        <span className={cn("pk-label", hideLabel && "sr-only")}>{label}</span>
        <div className="flex items-center gap-3">
          <button type="button" id={id} onClick={() => onChange(value)} className="inline-flex h-11 min-w-[132px] flex-none items-center justify-center rounded-[var(--radius-md)] border border-line-strong bg-surface px-4 text-body font-semibold text-ink hover:bg-fill-hover">
            {formatNumber(n)}
          </button>
          {help && <span className="text-caption text-ink-muted">{help}</span>}
        </div>
      </div>
    );
  }
  return (
    <div className="pk-field">
      <label className={cn("pk-label", hideLabel && "sr-only")} htmlFor={id}>
        {label}
      </label>
      <div className="flex items-center gap-3">
        <div className="inline-flex h-11 flex-none items-center rounded-[var(--radius-md)] border border-line-strong bg-surface">
          <button type="button" className="grid size-11 place-items-center text-ink hover:bg-fill-hover disabled:text-ink-disabled" aria-label="One less" disabled={n <= 0} onClick={() => onChange(String(Math.max(0, n - 1)))}>
            <span aria-hidden className="text-title leading-none">−</span>
          </button>
          <input
            id={id}
            inputMode="numeric"
            className="h-full w-14 border-0 bg-transparent text-center text-body font-semibold text-ink outline-none"
            value={value}
            onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, "").slice(0, 6))}
          />
          <button type="button" className="grid size-11 place-items-center text-ink hover:bg-fill-hover" aria-label="One more" onClick={() => onChange(String(n + 1))}>
            <Icons.add className="pk-ico-sm" aria-hidden />
          </button>
        </div>
        {help && <span className="text-caption text-ink-muted">{help}</span>}
      </div>
    </div>
  );
}

export function DeleteDialog({ product, onClose, onHide, onDeleted }: { product: { id: string; name: string; visible: boolean }; onClose: () => void; onHide: () => void; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const remove = async () => {
    setBusy(true);
    const r = await fetch(`/api/shop/products/${product.id}`, { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (r?.ok) return onDeleted();
    const d = await r?.json().catch(() => null);
    if (d?.code === "HAS_ORDERS") setBlocked(d.error);
    else showToast(d?.error ?? "Couldn't delete. Try again.");
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={blocked ? "This product has orders" : `Delete ${product.name}?`}
      description={blocked ?? "It leaves your shop, search and the feed. This can't be undone. You can hide it instead."}
      actions={
        <>
          <Button onClick={onClose}>Cancel</Button>
          {product.visible && (
            <Button variant={blocked ? "brand" : "secondary"} onClick={onHide}>
              Hide instead
            </Button>
          )}
          {!blocked && (
            <Button variant="danger" loading={busy} onClick={() => void remove()}>
              Delete
            </Button>
          )}
        </>
      }
    />
  );
}

"use client";

import { cn } from "@/lib/utils";
import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import ProductDetailModal from "@/components/ProductDetailModal";
import { Icons } from "@/components/icons";
import {
  Banner,
  Button,
  Checkbox,
  Chip,
  ChipRow,
  CountBadge,
  EmptyState,
  Menu,
  ProductCard,
  ProductCardSkeleton,
  ProductGrid,
  SheetOrDialog,
  Switch,
  TextField,
  showToast,
} from "@/components/pk";
import type { ProductData } from "@/hooks/useApi";
import { plural } from "@/lib/format";
import type { DiscoverProduct } from "@/lib/discover";
import { useAuthStore } from "@/store/authStore";
import { useCartStore } from "@/store/cartStore";
import { useSignInPrompt } from "@/store/signInPromptStore";
import { useWishlistStore } from "@/store/wishlistStore";
import { NO_FILTERS, SORT_LABELS, activeCount, useUrlFilters, writeFilters, type Filters, type SortKey } from "./filters";

export interface BrowseResult {
  total: number;
  shopCount: number;
  marketCount: number;
  endingToday: number;
  sort: SortKey;
  markets: { slug: string; name: string; count: number }[];
  /** Deals only: top-level categories that have deals, ignoring the picked one. */
  dealCategories?: { slug: string; name: string; count: number }[];
  category: { name: string; slug: string; parent: { name: string; slug: string } | null; children: { name: string; slug: string }[] } | null;
}

interface ProductBrowserProps {
  /** What is being browsed: a search, a category, or deals only. */
  base: { q?: string; category?: string; deals?: boolean; endingSoon?: boolean; shop?: string; market?: string };
  sorts: SortKey[];
  /** "12 products in 4 markets" */
  summary: (result: BrowseResult) => string;
  /** Desktop heading area; gets the summary and the sort button. */
  head?: (parts: { summary: string | null; sort: ReactNode }) => ReactNode;
  /** Chip rows above the filters (subcategories, deal groups). */
  chips?: ReactNode;
  /** Phone: show the Filters / Market / Price / In stock chips. */
  filterChips?: boolean;
  /** Shown when nothing matches and no filter is on. */
  empty: ReactNode;
  /** Desktop columns when there's no filter panel: 4, or 3 beside a side column (storefront). */
  columns?: 3 | 4;
  /** Hide the summary, sort and filter chips while there is nothing at all to browse. */
  bareWhenEmpty?: boolean;
  onResult?: (result: BrowseResult) => void;
}

const PAGE = 24;

/** Keeps sort labels lined up beside the checked one. */
function Blank(props: { className?: string }) {
  return <span className={props.className} aria-hidden />;
}

/** The old product modal stands in for the product page until Phase 2d. */
function toModalData(p: DiscoverProduct): ProductData {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    price: p.price,
    originalPrice: p.wasPrice ?? undefined,
    images: p.photos,
    category: "",
    stock: p.stock,
    isAvailable: true,
    shopId: { id: p.shopId, name: p.shopName },
    views: 0,
    rating: p.rating ?? 0,
    reviews: p.reviewCount,
    createdAt: p.createdAt,
    updatedAt: p.createdAt,
  };
}

function FilterFields({ draft, setDraft, markets }: { draft: Filters; setDraft: (f: Filters) => void; markets: BrowseResult["markets"] }) {
  const toggleMarket = (slug: string) =>
    setDraft({ ...draft, markets: draft.markets.includes(slug) ? draft.markets.filter((m) => m !== slug) : [...draft.markets, slug] });
  return (
    <div className="flex flex-col gap-5">
      {markets.length > 0 && (
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="mb-2 text-body-sm font-medium text-ink">Market</legend>
          <div className="flex flex-wrap gap-2">
            <Chip selected={draft.markets.length === 0} onClick={() => setDraft({ ...draft, markets: [] })}>
              All markets
            </Chip>
            {markets.map((m) => (
              <Chip key={m.slug} selected={draft.markets.includes(m.slug)} onClick={() => toggleMarket(m.slug)}>
                {m.name}
              </Chip>
            ))}
          </div>
        </fieldset>
      )}
      <PriceFields draft={draft} setDraft={setDraft} />
      <ShowSwitches draft={draft} setDraft={setDraft} />
    </div>
  );
}

function PriceFields({ draft, setDraft, onCommit }: { draft: Filters; setDraft: (f: Filters) => void; onCommit?: () => void }) {
  const clean = (v: string) => v.replace(/[^\d.]/g, "");
  return (
    <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
      <legend className="mb-2 text-body-sm font-medium text-ink">Price (K)</legend>
      <div className="flex items-center gap-2">
        <TextField
          label="Lowest price"
          className="min-w-0 flex-1 [&_input]:w-full [&_input]:min-w-0 [&_label]:sr-only"
          fieldClassName="min-w-0"
          prefix="K"
          inputMode="decimal"
          placeholder="Min"
          value={draft.min}
          onChange={(e) => setDraft({ ...draft, min: clean(e.target.value) })}
          onBlur={onCommit}
          onKeyDown={(e) => e.key === "Enter" && onCommit?.()}
        />
        <span className="text-body-sm text-ink-muted">to</span>
        <TextField
          label="Highest price"
          className="min-w-0 flex-1 [&_input]:w-full [&_input]:min-w-0 [&_label]:sr-only"
          fieldClassName="min-w-0"
          prefix="K"
          inputMode="decimal"
          placeholder="Max"
          value={draft.max}
          onChange={(e) => setDraft({ ...draft, max: clean(e.target.value) })}
          onBlur={onCommit}
          onKeyDown={(e) => e.key === "Enter" && onCommit?.()}
        />
      </div>
    </fieldset>
  );
}

function ShowSwitches({ draft, setDraft }: { draft: Filters; setDraft: (f: Filters) => void }) {
  return (
    <div className="flex flex-col gap-3">
      <Switch label="In stock only" checked={draft.inStock} onChange={(e) => setDraft({ ...draft, inStock: e.target.checked })} />
      <Switch label="Verified shops only" checked={draft.verified} onChange={(e) => setDraft({ ...draft, verified: e.target.checked })} />
      <Switch label="On sale" checked={draft.onSale} onChange={(e) => setDraft({ ...draft, onSale: e.target.checked })} />
    </div>
  );
}

/** Desktop: the filter card on the left. Changes apply at once (prices when you leave the field). */
function FilterPanel({ filters, setFilters, markets }: { filters: Filters; setFilters: (f: Filters) => void; markets: BrowseResult["markets"] }) {
  const [price, setPrice] = useState(filters);
  // Keep typed prices in step when filters change from elsewhere (Clear all, Back).
  const priceKey = `${filters.min}|${filters.max}`;
  const [seenPrice, setSeenPrice] = useState(priceKey);
  if (seenPrice !== priceKey) {
    setSeenPrice(priceKey);
    setPrice(filters);
  }
  const commitPrice = () => {
    if (price.min !== filters.min || price.max !== filters.max) setFilters({ ...filters, min: price.min, max: price.max });
  };
  return (
    <aside className="hidden w-[240px] flex-none flex-col gap-4 self-start rounded-[var(--radius-lg)] border border-line bg-surface p-4 lg:flex" aria-label="Filters">
      {markets.length > 0 && (
        <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
          <legend className="mb-2 text-body-sm font-semibold text-ink">Market</legend>
          {markets.map((m) => (
            <div key={m.slug} className="flex items-center justify-between gap-2">
              <Checkbox
                label={m.name}
                checked={filters.markets.includes(m.slug)}
                onChange={(e) =>
                  setFilters({
                    ...filters,
                    markets: e.target.checked ? [...filters.markets, m.slug] : filters.markets.filter((s) => s !== m.slug),
                  })
                }
              />
              <span className="text-caption text-ink-muted">{m.count}</span>
            </div>
          ))}
        </fieldset>
      )}
      <div className="border-t border-line pt-4">
        <PriceFields draft={price} setDraft={setPrice} onCommit={commitPrice} />
      </div>
      <div className="flex flex-col gap-3 border-t border-line pt-4">
        <p className="m-0 text-body-sm font-semibold text-ink">Show</p>
        <ShowSwitches draft={filters} setDraft={setFilters} />
      </div>
      {activeCount(filters) > 0 && (
        <div className="border-t border-line pt-3">
          <Button variant="ghost" size="sm" onClick={() => setFilters({ ...NO_FILTERS, sort: filters.sort })}>
            Clear all
          </Button>
        </div>
      )}
    </aside>
  );
}

export function ProductBrowser({ base, sorts, summary, head, chips, filterChips = true, columns = 4, empty, bareWhenEmpty = false, onResult }: ProductBrowserProps) {
  const { filters, setFilters } = useUrlFilters();

  const [products, setProducts] = useState<DiscoverProduct[]>([]);
  const [result, setResult] = useState<BrowseResult | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<Filters>(filters);
  const [draftCount, setDraftCount] = useState<number | null>(null);
  const requestId = useRef(0);
  const sentinel = useRef<HTMLDivElement>(null);

  const query = useCallback(
    (f: Filters, pageNo: number, limit = PAGE) => {
      const params = writeFilters(new URLSearchParams(), f);
      if (base.q) params.set("q", base.q);
      if (base.category) params.set("category", base.category);
      if (base.deals) params.set("deals", "1");
      if (base.endingSoon) params.set("endingSoon", "1");
      if (base.shop) params.set("shop", base.shop);
      // A market page browses one market; the market filter isn't offered there.
      if (base.market) params.set("markets", base.market);
      params.set("page", String(pageNo));
      params.set("limit", String(limit));
      return `/api/discover/products?${params}`;
    },
    [base.q, base.category, base.deals, base.endingSoon, base.shop, base.market]
  );

  const load = useCallback(
    async (pageNo: number) => {
      const id = ++requestId.current;
      setLoading(true);
      setError(false);
      try {
        const res = await fetch(query(filters, pageNo));
        if (!res.ok) throw new Error("products");
        const data = (await res.json()) as BrowseResult & { products: DiscoverProduct[]; totalPages: number };
        if (id !== requestId.current) return;
        setProducts((list) => (pageNo === 1 ? data.products : [...list, ...data.products.filter((p) => !list.some((x) => x.id === p.id))]));
        setPage(pageNo);
        setTotalPages(data.totalPages);
        setResult(data);
        onResult?.(data);
      } catch {
        if (id === requestId.current) setError(true);
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [filters, onResult, query]
  );

  useEffect(() => {
    // New filters or a new search: start again from the first page.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading state for the fetch that follows
    void load(1);
  }, [load]);

  useEffect(() => {
    const node = sentinel.current;
    if (!node || loading || error || page >= totalPages) return;
    const observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && void load(page + 1), { rootMargin: "800px 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [error, load, loading, page, totalPages]);

  // The sheet's button says how many products the draft filters would show.
  useEffect(() => {
    if (!sheetOpen) return;
    let active = true;
    const timer = window.setTimeout(() => {
      fetch(query(draft, 1, 1))
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => active && data && setDraftCount(data.total))
        .catch(() => {});
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [draft, query, sheetOpen]);

  const openSheet = () => {
    setDraft(filters);
    setDraftCount(result?.total ?? null);
    setSheetOpen(true);
  };

  const activeSort = filters.sort ?? result?.sort ?? sorts[0];
  const sortMenu = (variant: "phone" | "desktop") => (
    <Menu
      trigger={
        variant === "phone" ? (
          <button type="button" className="inline-flex h-11 items-center gap-1 text-body-sm font-semibold text-ink-brand">
            <Icons.sort className="pk-ico-sm" aria-hidden />
            {SORT_LABELS[activeSort]}
          </button>
        ) : (
          <Button size="sm" icon={Icons.sort}>
            Sort: {SORT_LABELS[activeSort]}
          </Button>
        )
      }
      items={sorts.map((s) => ({
        label: SORT_LABELS[s],
        icon: s === activeSort ? Check : Blank,
        onSelect: () => setFilters({ ...filters, sort: s }),
      }))}
    />
  );

  const count = activeCount(filters);
  const summaryText = result ? summary(result) : null;
  const filtered = count > 0;
  const bare = bareWhenEmpty && !filtered && !loading && !error && result?.total === 0;

  return (
    <div className="flex flex-col gap-3 lg:gap-4">
      {head?.({ summary: summaryText, sort: bare ? null : sortMenu("desktop") })}
      {chips}
      {filterChips && !bare && (
        <ChipRow label="Filters" className="px-4 lg:hidden">
          <Chip variant="outline" icon={Icons.filters} onClick={openSheet} aria-label={count ? `Filters, ${count} on` : "Filters"}>
            Filters
            {count > 0 && <CountBadge count={count} className="static ml-1" />}
          </Chip>
          <Chip variant="outline" selected={filters.markets.length > 0} onClick={openSheet}>
            {filters.markets.length === 1 ? result?.markets.find((m) => m.slug === filters.markets[0])?.name ?? "Market" : "Market"}
          </Chip>
          <Chip variant="outline" selected={Boolean(filters.min || filters.max)} onClick={openSheet}>
            Price
          </Chip>
          <Chip selected={filters.inStock} onClick={() => setFilters({ ...filters, inStock: !filters.inStock })}>
            In stock
          </Chip>
        </ChipRow>
      )}

      <div className={cn("flex items-center justify-between px-4 lg:hidden", bare && "hidden")}>
        <p className="m-0 text-caption text-ink-muted" aria-live="polite">
          {summaryText ?? " "}
        </p>
        {sortMenu("phone")}
      </div>

      <div className="flex gap-6 px-4 lg:px-0">
        {filterChips && <FilterPanel filters={filters} setFilters={setFilters} markets={result?.markets ?? []} />}
        <div className="min-w-0 flex-1">
          {error && products.length === 0 ? (
            <Banner tone="danger" title="Products didn't load" actions={<Button size="sm" onClick={() => void load(1)}>Try again</Button>}>
              Check your connection, then try again.
            </Banner>
          ) : !loading && products.length === 0 ? (
            filtered ? (
              <EmptyState
                icon={Icons.filters}
                title="Nothing matches these filters"
                action={<Button onClick={() => setFilters({ ...NO_FILTERS, sort: filters.sort })}>Clear filters</Button>}
              >
                Try fewer filters or a wider price range.
              </EmptyState>
            ) : (
              empty
            )
          ) : (
            <DiscoverProductGrid
              products={products}
              className={columns === 3 ? "lg:grid-cols-3" : filterChips ? "lg:grid-cols-3 xl:grid-cols-4" : "lg:grid-cols-4"}
              stagger={PAGE}
              trailing={loading && Array.from({ length: products.length ? 4 : 8 }, (_, i) => <ProductCardSkeleton key={`s${i}`} />)}
            />
          )}
          {error && products.length > 0 && (
            <div className="flex justify-center py-4">
              <Button onClick={() => void load(page + 1)}>Load more products</Button>
            </div>
          )}
          <div ref={sentinel} aria-hidden />
        </div>
      </div>

      <SheetOrDialog
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title="Filters"
        footer={
          <>
            <Button size="lg" onClick={() => setDraft({ ...NO_FILTERS, sort: draft.sort })}>
              Clear all
            </Button>
            <Button
              variant="primary"
              size="lg"
              className="flex-1"
              onClick={() => {
                setFilters(draft);
                setSheetOpen(false);
              }}
            >
              {draftCount === null ? "Show products" : draftCount === 0 ? "No products" : `Show ${plural(draftCount, "product")}`}
            </Button>
          </>
        }
      >
        <FilterFields draft={draft} setDraft={setDraft} markets={result?.markets ?? []} />
      </SheetOrDialog>

    </div>
  );
}

/**
 * Product cards with everything they do: the heart saves, Add puts it in the
 * cart (or asks a guest to sign in first), and the card opens the product.
 * Search, category, deals, the market page and the storefront all use it.
 */
export function DiscoverProductGrid({
  products,
  className,
  stagger = 24,
  trailing,
}: {
  products: DiscoverProduct[];
  className?: string;
  /** Cards animate in groups of this many, so a loaded page doesn't wait on the whole list. */
  stagger?: number;
  /** Skeleton cards while more load. */
  trailing?: ReactNode;
}) {
  const router = useRouter();
  const signedIn = useAuthStore((s) => s.isAuthenticated && s.user?.role === "customer");
  const addItem = useCartStore((s) => s.addItem);
  const wishlist = useWishlistStore((s) => s.items);
  const toggleSaved = useWishlistStore((s) => s.toggle);
  const askToSignIn = useSignInPrompt((s) => s.open);
  const [open, setOpen] = useState<DiscoverProduct | null>(null);

  const add = (p: DiscoverProduct) => {
    const line = {
      productId: p.id,
      name: p.name,
      image: p.photo ?? undefined,
      price: p.price,
      originalPrice: p.wasPrice ?? undefined,
      stock: p.isService ? 1 : p.stock,
      shopId: p.shopId,
      shopName: p.shopName,
    };
    if (!signedIn) {
      askToSignIn({
        title: "Sign in to add to cart",
        description: `You'll come straight back to the ${p.name.toLowerCase()}.`,
        onSignedIn: () => {
          addItem(line);
          showToast(`Added ${p.name} to your cart`);
        },
      });
      return;
    }
    addItem(line);
    showToast("Added to cart", { action: { label: "View cart", onClick: () => router.push("/customer/cart") } });
  };

  const save = (p: DiscoverProduct) => {
    const added = toggleSaved(toModalData(p));
    showToast(added ? "Saved" : "Removed from Saved");
  };

  return (
    <>
      <ProductGrid className={className}>
        {products.map((p, i) => (
          <ProductCard
            key={p.id}
            style={{ ["--i" as string]: i % stagger }}
            product={{
              id: p.id,
              name: p.name,
              price: p.price,
              wasPrice: p.wasPrice,
              stock: p.stock,
              isService: p.isService,
              photo: p.photo,
              rating: p.rating,
              reviewCount: p.reviewCount,
              shopName: p.shopName,
              marketName: p.marketName,
              endsAt: p.endsAt,
              href: "#",
            }}
            saved={wishlist.some((w) => w.id === p.id)}
            onSave={() => save(p)}
            onAdd={() => add(p)}
            onOpen={() => setOpen(p)}
          />
        ))}
        {trailing}
      </ProductGrid>
      {open && (
        <ProductDetailModal
          isOpen
          onClose={() => setOpen(null)}
          product={toModalData(open)}
          shopName={open.shopName}
          primaryActionLabel="Add to cart"
          onPrimaryAction={() => {
            add(open);
            setOpen(null);
          }}
        />
      )}
    </>
  );
}

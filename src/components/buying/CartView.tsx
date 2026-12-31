"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useKept } from "@/lib/pageMemory";
import { DiscoverProductGrid } from "@/components/discover/ProductBrowser";
import { DesktopBar } from "@/components/discover/shared";
import { Icons } from "@/components/icons";
import { Avatar, Banner, Button, EmptyState, IconButton, LogoSlot, Picture, ProductCardSkeleton, QuantityStepper, Skeleton, StockLabel, TopBar, VerifiedTick, showToast } from "@/components/pk";
import type { DiscoverProduct } from "@/lib/discover";
import { formatMoney, plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { useCartStore } from "@/store/cartStore";
import { useQuickView } from "@/store/quickViewStore";
import { useRecentlyViewed } from "@/store/recentlyViewedStore";
import { useSignInPrompt } from "@/store/signInPromptStore";
import { useCartCheck, type ViewLine, type ViewShop } from "./useCartCheck";

export const CHECKOUT_PATH = "/customer/checkout";

/** "2 shops at Town Center", "2 shops in 2 markets". */
export function pickupsLine(shops: { marketName: string | null }[]): string {
  const markets = [...new Set(shops.map((s) => s.marketName).filter(Boolean))];
  const count = plural(shops.length, "shop");
  if (markets.length === 1) return `${count} at ${markets[0]}`;
  if (markets.length > 1) return `${count} in ${markets.length} markets`;
  return count;
}

/** The words under a line that can't be ordered as it is. */
function blockedText(line: ViewLine, shop: ViewShop): string {
  if (line.state === "sold_out") return line.variantId ? "Sold out in this size" : "Sold out";
  if (line.state === "choose") return "Choose a size again";
  if (!shop.trading) return "This shop isn't taking orders right now";
  return "No longer available";
}

function CartLineRow({ line, shop, onChoose }: { line: ViewLine; shop: ViewShop; onChoose: (line: ViewLine) => void }) {
  const removeLines = useCartStore((s) => s.removeLines);
  const addItem = useCartStore((s) => s.addItem);
  const items = useCartStore((s) => s.items);
  const applyCheck = useCartStore((s) => s.applyCheck);
  const blocked = !line.included;
  const remove = () => {
    const stored = items.find((i) => i.productId === line.productId && (i.variantId ?? null) === line.variantId);
    removeLines([{ productId: line.productId, variantId: line.variantId }]);
    if (!stored) return;
    showToast(`Removed ${line.name}`, { action: { label: "Undo", onClick: () => addItem(stored, stored.quantity) } });
  };
  const setQuantity = (quantity: number) =>
    applyCheck([{ productId: line.productId, variantId: line.variantId, price: line.price, stock: line.stock, quantity: Math.max(1, Math.min(quantity, line.stock || 1)) }]);

  return (
    <li className="flex gap-3 py-3">
      <Link href={line.href} className={cn("block size-[72px] flex-none overflow-hidden rounded-[var(--radius-sm)]", blocked && "opacity-60")} tabIndex={-1} aria-hidden>
        <Picture src={line.photo} alt="" sizes="72px" className="size-full" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start justify-between gap-2">
          <Link href={line.href} className={cn("line-clamp-2 text-body font-medium text-ink hover:underline", blocked && "text-ink-muted")}>
            {line.name}
          </Link>
          <IconButton icon={Icons.delete} label={`Remove ${line.name}`} onClick={remove} className="-my-2.5 -mr-2.5 flex-none" />
        </div>
        {line.variantText && <span className="text-caption text-ink-muted">{line.variantText}</span>}
        {blocked ? (
          <span className="pk-stock pk-stock-out">{blockedText(line, shop)}</span>
        ) : (
          !line.uncounted && <StockLabel stock={line.stock} />
        )}
        {!blocked && line.quantity > 1 && <span className="text-caption text-ink-muted">{formatMoney(line.price)} each</span>}
        {line.note && (
          <span className="text-caption font-medium text-warning" role="status">
            {line.note}
          </span>
        )}
        <div className="mt-1 flex items-center justify-between gap-3">
          {blocked ? (
            line.hasOptions && line.state !== "unavailable" ? (
              <Button size="sm" onClick={() => onChoose(line)}>
                Choose another size
              </Button>
            ) : (
              <span />
            )
          ) : (
            <QuantityStepper value={line.quantity} onChange={setQuantity} max={line.stock} label={`Quantity of ${line.name}`} />
          )}
          <span className={cn("pk-price text-title-sm", blocked && "text-ink-muted")}>{formatMoney(line.price * (blocked ? 1 : line.quantity))}</span>
        </div>
      </div>
    </li>
  );
}

function ShopCard({ shop, index, pickups, onChoose }: { shop: ViewShop; index: number; pickups: number; onChoose: (line: ViewLine) => void }) {
  const meta = [shop.marketName, shop.trading ? shop.statusLabel : null].filter(Boolean).join(" · ");
  return (
    <section className="pk-card pk-card-pad" aria-label={shop.name}>
      <header className="flex items-center gap-3">
        <Avatar name={shop.name} src={shop.logo} kind="shop" />
        <div className="min-w-0">
          <p className="m-0 flex items-center gap-1 text-body font-semibold text-ink">
            <span className="truncate">{shop.name}</span>
            {shop.verified && <VerifiedTick />}
          </p>
          {meta && <p className="m-0 truncate text-caption text-ink-muted">{meta}</p>}
        </div>
      </header>
      <ul className="m-0 list-none divide-y divide-line p-0">
        {shop.lines.map((line) => (
          <CartLineRow key={line.key} line={line} shop={shop} onChoose={onChoose} />
        ))}
      </ul>
      <footer className="flex items-center justify-between gap-3 border-t border-line pt-3 text-body-sm">
        <span className="text-caption text-ink-muted">
          {shop.included.length === 0 ? "Not included" : pickups > 1 ? `Pickup ${index} of ${pickups}` : ""}
        </span>
        <span className="text-ink">
          Subtotal <strong className="font-semibold">{formatMoney(shop.subtotal)}</strong>
        </span>
      </footer>
    </section>
  );
}

function SummaryRows({ itemCount, total, pickups }: { itemCount: number; total: number; pickups: ViewShop[] }) {
  return (
    <dl className="m-0 flex flex-col gap-3 text-body-sm">
      <div className="flex justify-between gap-3">
        <dt className="text-ink-muted">Items ({itemCount})</dt>
        <dd className="m-0 text-ink">{formatMoney(total)}</dd>
      </div>
      {pickups.length > 0 && (
        <div className="flex justify-between gap-3">
          <dt className="text-ink-muted">Pickups</dt>
          <dd className="m-0 text-right text-ink">{pickupsLine(pickups)}</dd>
        </div>
      )}
      <div className="flex justify-between gap-3">
        <dt className="text-ink-muted">Delivery</dt>
        <dd className="m-0 text-ink">Collect at the shop</dd>
      </div>
      <div className="flex justify-between gap-3 border-t border-line pt-3 text-body font-semibold">
        <dt>Total</dt>
        <dd className="m-0">{formatMoney(total)}</dd>
      </div>
    </dl>
  );
}

/** Products this browser opened lately, for the empty cart. */
function RecentlyViewed() {
  const ids = useRecentlyViewed((s) => s.ids);
  const key = ids.slice(0, 8).join(",");
  const [result, setResult] = useKept<{ key: string; products: DiscoverProduct[] } | null>(`recent:${key}`, null);
  useEffect(() => {
    if (!key) return;
    let active = true;
    fetch(`/api/discover/products?ids=${key}&limit=8`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((data: { products: DiscoverProduct[] }) => active && setResult({ key, products: data.products }))
      .catch(() => active && setResult((old) => old ?? { key, products: [] }));
    return () => {
      active = false;
    };
  }, [key, setResult]);
  if (!key) return null;
  const products = result?.key === key ? result.products : null;
  if (products && products.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="m-0 text-title-sm font-semibold">You looked at these</h2>
      {products ? (
        <DiscoverProductGrid products={products} />
      ) : (
        <div className="grid grid-cols-2 gap-3 bp-md:grid-cols-3 lg:grid-cols-4">
          {[0, 1].map((i) => (
            <ProductCardSkeleton key={i} />
          ))}
        </div>
      )}
    </section>
  );
}

function CheckoutButton({ disabled, className }: { disabled: boolean; className?: string }) {
  const router = useRouter();
  const signedIn = useAuthStore((s) => s.isAuthenticated && s.user?.role === "customer");
  const ask = useSignInPrompt((s) => s.open);
  const go = () => {
    if (signedIn) return router.push(CHECKOUT_PATH);
    // Visitors fill the cart freely and sign in to place the order (question 12).
    ask({ title: "Sign in to place your order", description: "Your cart stays as it is.", onSignedIn: () => CHECKOUT_PATH });
  };
  return (
    <Button variant="primary" size="lg" onClick={go} disabled={disabled} className={className}>
      Checkout
    </Button>
  );
}

/**
 * The cart (/cart), for visitors and customers: one card per shop, since each
 * shop is a separate pickup. Lines are checked against today's price and
 * stock; anything that changed says so on the line.
 */
export function CartView() {
  const cart = useCartCheck();
  const openQuickView = useQuickView((s) => s.open);
  const removeLines = useCartStore((s) => s.removeLines);
  const items = useCartStore((s) => s.items);
  // "Choose another size": once the new size is in the cart, the sold-out line goes.
  const replacing = useRef<ViewLine | null>(null);
  useEffect(() => {
    const old = replacing.current;
    if (!old) return;
    const added = items.some((i) => i.productId === old.productId && (i.variantId ?? null) !== old.variantId);
    if (added) {
      replacing.current = null;
      removeLines([{ productId: old.productId, variantId: old.variantId }]);
    }
  }, [items, removeLines]);
  const choose = (line: ViewLine) => {
    replacing.current = line;
    openQuickView(line.href.replace(/^\/p\//, ""));
  };

  const { shops, pickups, itemCount, total } = cart;
  const empty = cart.mounted && shops.length === 0;
  const summary = cart.mounted && !empty;
  const issue = cart.changedCount;

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar title="Cart" />
      <DesktopBar />
      <div className="mx-auto w-full max-w-[1072px] flex-1 px-4 pb-6 pt-4 lg:px-0 lg:pt-6">
        <div className="mb-4 hidden lg:block">
          <h1 className="m-0 text-title font-semibold">Cart</h1>
          {summary && (
            <p className="m-0 mt-1 text-body-sm text-ink-muted">
              {plural(itemCount, "item")} from {plural(pickups.length, "shop")}
            </p>
          )}
        </div>

        {!cart.mounted ? (
          <div className="flex flex-col gap-3 lg:max-w-[688px]">
            <Skeleton className="h-14 rounded-[var(--radius-md)]" />
            <Skeleton className="h-64 rounded-[var(--radius-lg)]" />
          </div>
        ) : empty ? (
          <div className="flex flex-col gap-6">
            <div className="pk-card">
              <EmptyState icon={Icons.cart} title="Your cart is empty" action={<Button variant="primary" href="/markets">Browse markets</Button>}>
                Add products from any shop. Each shop is a separate pickup, and you pay when you collect.
              </EmptyState>
            </div>
            <RecentlyViewed />
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-6">
            <div className="flex min-w-0 flex-col gap-3">
              {cart.status === "error" ? (
                <Banner tone="danger" title="We couldn't check prices and stock" actions={<Button size="sm" onClick={cart.retry}>Try again</Button>}>
                  Your cart is as you left it. Check your connection.
                </Banner>
              ) : issue > 0 ? (
                <Banner tone="warning" icon={Icons.warning} title={`${plural(issue, "item")} changed since you added ${issue === 1 ? "it" : "them"}`}>
                  Check {issue === 1 ? "it" : "them"} before you check out.
                </Banner>
              ) : (
                <Banner tone="info" icon={Icons.info}>
                  Each shop is a separate pickup. You pay each shop when you collect.
                </Banner>
              )}
              {shops.map((shop) => (
                <ShopCard key={shop.id} shop={shop} index={pickups.indexOf(shop) + 1} pickups={pickups.length} onChoose={choose} />
              ))}
            </div>

            <aside className="pk-card pk-card-pad flex flex-col gap-4 lg:sticky lg:top-[calc(var(--topbar-h-desktop)+24px)] lg:p-5" aria-label="Summary">
              <h2 className="m-0 hidden text-title-sm font-semibold lg:block">Summary</h2>
              <SummaryRows itemCount={itemCount} total={total} pickups={pickups} />
              <p className="m-0 text-body-sm text-ink-muted">Pay at pickup with cash or mobile money.</p>
              <CheckoutButton disabled={itemCount === 0} className="hidden w-full lg:flex" />
              <div className="hidden items-center justify-between gap-3 border-t border-line pt-4 lg:flex">
                <p className="m-0 text-caption text-ink-muted">Delivery is coming soon. For now you collect from the shop.</p>
                <LogoSlot name="Yango" size="sm" comingSoon />
              </div>
            </aside>
          </div>
        )}
      </div>

      {summary && (
        <div className="pk-actionbar items-center">
          <div className="min-w-0 flex-1">
            <p className="m-0 text-title-sm font-semibold text-ink">{formatMoney(total)}</p>
            <p className="m-0 truncate text-caption text-ink-muted">
              {plural(itemCount, "item")} · {plural(pickups.length, "pickup")}
            </p>
          </div>
          <CheckoutButton disabled={itemCount === 0} className="flex-none px-10" />
        </div>
      )}
    </div>
  );
}

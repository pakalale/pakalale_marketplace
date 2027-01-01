"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useKept } from "@/lib/pageMemory";
import { appScroller } from "@/lib/appScroll";
import { Icons } from "@/components/icons";
import {
  Avatar,
  Banner,
  Button,
  EmptyState,
  IconButton,
  Picture,
  Price,
  QuantityStepper,
  Rating,
  Skeleton,
  StockLabel,
  VerifiedTick,
  Countdown,
  showToast,
} from "@/components/pk";
import { CartButton } from "@/components/app/TopActions";
import { DesktopBar, shareLink, useMessageShop, useOtherRole } from "@/components/discover/shared";
import { DiscoverProductGrid, toSavedItem } from "@/components/discover/ProductBrowser";
import { Reviews } from "@/components/discover/Reviews";
import { DELIVERY_INTEGRATION_ENABLED } from "@/lib/delivery/config";
import { formatDate, formatMoney } from "@/lib/format";
import { productHref } from "@/lib/productLink";
import { cameFrom } from "@/lib/viewSource";
import { cn } from "@/lib/utils";
import { useWishlistStore } from "@/store/wishlistStore";
import { OptionPicker, useOptionChoice, versionWords } from "./OptionPicker";
import type { ProductDetail } from "./types";
import { useRecentlyViewed } from "@/store/recentlyViewedStore";
import { useAddToCart } from "./useAddToCart";
import { photoLook, type Photo } from "@/lib/photoShape";
import ImageViewerModal from "@/components/ImageViewerModal";

/** Phones: swipe through the photos, with a 1/4 count and dots. */
function PhoneGallery({ photos, details, name, onPhoto }: { photos: string[]; details?: Photo[]; name: string; onPhoto?: (index: number) => void }) {
  const [index, setIndex] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const list = photos.length ? photos : [null];
  return (
    <div className="relative lg:hidden">
      <div
        ref={strip}
        className="pk-gallery aspect-square bp-md:aspect-[4/3]"
        aria-label={`Photos of ${name}`}
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
        }}
      >
        {list.map((src, i) => (
          <button key={(src ?? "none") + i} type="button" className="h-full w-full" onClick={() => onPhoto?.(i)} aria-label={`View photo ${i + 1} of ${list.length}`}>
            <Picture src={src} alt={list.length > 1 ? `${name}, photo ${i + 1} of ${list.length}` : name} className="h-full w-full" sizes="100vw" priority={i === 0} {...photoLook(details?.[i])} />
          </button>
        ))}
      </div>
      {list.length > 1 && (
        <>
          <span className="pk-post-count">
            {index + 1}/{list.length}
          </span>
          <div className="pk-gallery-dots absolute inset-x-0 bottom-3" aria-hidden>
            {list.map((_, i) => (
              <span key={i} data-on={i === index} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Desktop: thumbnails down the left, the chosen photo large. */
function DesktopGallery({ photos, details, name, onPhoto }: { photos: string[]; details?: Photo[]; name: string; onPhoto?: (index: number) => void }) {
  const [index, setIndex] = useState(0);
  const list = photos.length ? photos : [null];
  return (
    <div className="hidden gap-3 lg:flex">
      {list.length > 1 && (
        <div className="flex flex-col gap-2">
          {list.map((src, i) => (
            <button key={(src ?? "none") + i} type="button" className="pk-thumb" aria-pressed={i === index} aria-label={`Photo ${i + 1} of ${list.length}`} onClick={() => setIndex(i)}>
              <Picture src={src} alt="" className="h-full w-full" sizes="72px" {...photoLook(details?.[i], "1:1")} />
            </button>
          ))}
        </div>
      )}
      <div className="min-w-0 flex-1 overflow-hidden rounded-[var(--radius-lg)] border border-line">
        <button type="button" className="block h-full w-full" onClick={() => onPhoto?.(index)} aria-label={`View photo ${index + 1} of ${list.length}`}>
          <Picture key={index} src={list[index]} alt={name} className="pk-anim-fade aspect-square w-full" sizes="(min-width: 1280px) 560px, 45vw" priority {...photoLook(details?.[index])} />
        </button>
      </div>
    </div>
  );
}

function InfoRow({ icon: Icon, title, children }: { icon: typeof Icons.walkIn; title: string; children?: ReactNode }) {
  return (
    <li className="flex gap-3">
      <Icon className="pk-ico mt-0.5 flex-none text-ink-muted" aria-hidden />
      <div className="flex min-w-0 flex-col">
        <span className="text-body-sm font-medium text-ink">{title}</span>
        {children && <span className="text-caption text-ink-muted">{children}</span>}
      </div>
    </li>
  );
}

/** How buying works here: where to collect, how to pay, and delivery. */
function PickupCard({ shop, note }: { shop: ProductDetail["shop"]; note?: string | null }) {
  const status = shop.status ? shop.status.label.charAt(0).toLowerCase() + shop.status.label.slice(1) : null;
  const where = [shop.address, status].filter(Boolean).join(" · ");
  // Checkout's pickup option is "Collect and pay cash at the shop".
  const pay = shop.payment ? shop.payment.replace(/ at pickup$/, " when you collect") : "Cash when you collect";
  return (
    <ul className="m-0 flex list-none flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4">
      <InfoRow icon={Icons.walkIn} title={shop.market ? `Collect at ${shop.market.name}` : "Collect from the shop"}>
        {where || note ? (
          <>
            {where}
            {where && note ? <br /> : null}
            {note}
          </>
        ) : null}
      </InfoRow>
      <InfoRow icon={Icons.cash} title="Pay at pickup">
        {pay}
      </InfoRow>
      {!DELIVERY_INTEGRATION_ENABLED && (
        <InfoRow icon={Icons.delivery} title="Delivery coming soon">
          For now, every order is collected from the shop
        </InfoRow>
      )}
    </ul>
  );
}

function ShopRow({ shop }: { shop: ProductDetail["shop"] }) {
  return (
    <Link href={`/s/${shop.id}`} className="pk-row flex items-center gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-3 hover:bg-fill-hover">
      <Avatar name={shop.name} src={shop.logo} kind="shop" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-1 text-body font-semibold text-ink">
          <span className="truncate">{shop.name}</span>
          {shop.verified && <VerifiedTick />}
        </span>
        {(shop.market || shop.replies) && (
          <span className="truncate text-caption text-ink-muted">{[shop.market?.name, shop.replies].filter(Boolean).join(" · ")}</span>
        )}
      </span>
      <Icons.open className="pk-ico flex-none text-ink-muted" aria-hidden />
    </Link>
  );
}

function Facts({ product: p }: { product: ProductDetail["product"] }) {
  const rows = [
    p.brand && ["Brand", p.brand],
    p.categoryName && ["Category", p.categoryName],
    ["Listed", formatDate(p.createdAt)],
  ].filter(Boolean) as [string, string][];
  return (
    <dl className="pk-facts m-0">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ProductSkeleton() {
  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-8 lg:p-6" aria-busy="true" aria-label="Loading product">
      <Skeleton className="aspect-square w-full lg:rounded-[var(--radius-lg)]" />
      <div className="flex flex-col gap-3 px-4 lg:px-0">
        <Skeleton className="h-7 w-4/5" />
        <Skeleton className="h-7 w-1/3" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="mt-2 h-16 w-full rounded-[var(--radius-lg)]" />
        <Skeleton className="h-32 w-full rounded-[var(--radius-lg)]" />
      </div>
    </div>
  );
}

/** Phone header: back, then the product's name once its heading has scrolled away; share and save. */
function PhoneBar({ title, showTitle, actions }: { title: string; showTitle: boolean; actions: ReactNode }) {
  const router = useRouter();
  const back = () => {
    if (window.history.length > 1) router.back();
    else router.replace("/");
  };
  return (
    <header className="pk-topbar pk-topbar-back pk-shell-mobile-only">
      <IconButton icon={Icons.back} label="Back" onClick={back} />
      <h1 className={cn("pk-topbar-title transition-opacity duration-150", showTitle ? "opacity-100" : "opacity-0")} aria-hidden={!showTitle}>
        {title}
      </h1>
      <div className="flex flex-none items-center">{actions}</div>
    </header>
  );
}

/**
 * The product page (/p/<slug>): photos, price and stock, colour and size,
 * the shop, how pickup and payment work, details, reviews and more from the
 * shop. Phones pin Message and Add to cart at the bottom.
 */
export function ProductView({ productKey }: { productKey: string }) {
  const [data, setData] = useKept<{ key: string; detail: ProductDetail } | null>(`product:${productKey}`, null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    fetch(`/api/discover/products/${encodeURIComponent(productKey)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((detail: ProductDetail) => active && setData({ key: productKey, detail }))
      .catch((e: Error) => active && setFailed(e.message === "404" ? "gone" : "error"));
    return () => {
      active = false;
    };
  }, [productKey, attempt, setData]);

  const detail = data?.key === productKey ? data.detail : null;

  if (!detail) {
    return (
      <>
        <PhoneBar title="" showTitle={false} actions={null} />
        <DesktopBar />
        {failed === "gone" ? (
          <EmptyState icon={Icons.products} title="This product isn't here any more" action={<Button href="/search">Search products</Button>}>
            The shop may have removed it or stopped trading.
          </EmptyState>
        ) : failed ? (
          <div className="p-4 lg:p-6">
            <Banner
              tone="danger"
              title="This product didn't load"
              actions={
                <Button
                  size="sm"
                  onClick={() => {
                    setFailed(null);
                    setAttempt((n) => n + 1);
                  }}
                >
                  Try again
                </Button>
              }
            >
              Check your connection, then try again.
            </Banner>
          </div>
        ) : (
          <ProductSkeleton />
        )}
      </>
    );
  }
  return <ProductBody key={detail.product.id} detail={detail} />;
}

function ProductBody({ detail }: { detail: ProductDetail }) {
  const { product: p, shop, more } = detail;
  const otherRole = useOtherRole();
  const { add, canBuy } = useAddToCart();
  const { messaging, message } = useMessageShop();
  const saved = useWishlistStore((s) => s.items.some((w) => w.id === p.id));
  const toggleSaved = useWishlistStore((s) => s.toggle);
  const choice = useOptionChoice(p.optionNames, p.variants);
  const [quantity, setQuantity] = useState(1);
  const [viewing, setViewing] = useState<number | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const picker = useRef<HTMLDivElement>(null);
  const [headingGone, setHeadingGone] = useState(false);
  const href = productHref(p);

  const variant = choice.variant;
  const hasOptions = p.optionNames.length > 0;
  const price = variant?.price ?? p.price;
  const stock = variant ? variant.stock : p.stock;
  const soldOut = !p.isService && p.stock <= 0;
  const max = p.isService ? undefined : Math.max(1, stock);
  const buying = canBuy && !detail.isOwner;

  // Count the view once per page, as the old product window did, and
  // remember it for the empty cart's "You looked at these".
  const remember = useRecentlyViewed((s) => s.viewed);
  useEffect(() => {
    fetch("/api/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "product_view", targetId: p.id, source: cameFrom(window.location.pathname) }) }).catch(() => {});
    remember(p.id);
  }, [p.id, remember]);

  // The phone bar shows the name once the page heading has scrolled under it.
  useEffect(() => {
    const node = heading.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => setHeadingGone(!entry.isIntersecting && entry.boundingClientRect.top < 56), { root: appScroller(), rootMargin: "-56px 0px 0px 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const save = () => {
    const added = toggleSaved(toSavedItem(p));
    showToast(added ? "Saved" : "Removed from Saved");
  };

  const addToCart = () => {
    if (hasOptions && !variant) {
      choice.setShowMissing(true);
      picker.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    add(
      { ...p, hasOptions: false },
      { quantity: Math.min(quantity, max ?? quantity), variant: variant ? { id: variant.id, label: variant.label, price: variant.price, stock: variant.stock } : undefined }
    );
  };

  const addDisabled = !p.orderable || soldOut || (Boolean(variant) && stock <= 0);
  const addLabel = !p.orderable ? "Not available" : soldOut ? "Sold out" : p.bookable ? "Book" : "Add to cart";
  const buyIcon = p.bookable ? Icons.time : Icons.cart;
  const share = () => void shareLink(p.name, href);
  const messageShop = () => void message(shop, href, { productId: p.id });

  const crumbs =
    p.crumbs.length > 0 ? (
      <nav aria-label="Breadcrumb" className="hidden text-body-sm text-ink-muted lg:block">
        {p.crumbs.map((c) => (
          <span key={c.slug}>
            <Link href={`/c/${c.slug}`} className="text-ink-brand underline underline-offset-2">
              {c.name}
            </Link>
            {" · "}
          </span>
        ))}
        <span aria-current="page">{p.name}</span>
      </nav>
    ) : null;

  return (
    <div className="flex min-h-dvh flex-col">
      <PhoneBar
        title={p.name}
        showTitle={headingGone}
        actions={
          <>
            <IconButton icon={Icons.share} label="Share" onClick={share} />
            <IconButton icon={Icons.saveProduct} label={saved ? "Remove from saved" : "Save"} pressed={saved} onClick={save} />
            {canBuy && <CartButton />}
          </>
        }
      />
      <DesktopBar />

      <div className="flex flex-1 flex-col gap-6 pb-6 lg:gap-8 lg:p-6">
        {crumbs}
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start lg:gap-8">
          <div>
            <PhoneGallery photos={p.photos} details={p.photoDetails} name={p.name} onPhoto={setViewing} />
            <DesktopGallery photos={p.photos} details={p.photoDetails} name={p.name} onPhoto={setViewing} />
          </div>

          <div className="flex flex-col gap-4 px-4 lg:px-0">
            <div className="flex flex-col gap-1">
              <h1 ref={heading} className="m-0 text-title text-ink lg:text-headline">
                {p.name}
              </h1>
              <Price amount={price} was={variant ? null : p.wasPrice} large />
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption">
                {!p.isService && <StockLabel stock={stock} of={variant ? versionWords(variant.options) : null} />}
                {p.endsAt && <span className="text-ink-muted">Promo ends in <Countdown endsAt={p.endsAt} /></span>}
                <Rating score={p.rating} count={p.reviewCount} />
              </div>
            </div>

            {!p.orderable && p.unavailableReason && (
              <Banner tone="warning" title="Not available to order">
                {p.unavailableReason}
              </Banner>
            )}

            {hasOptions && p.orderable && (
              <div ref={picker}>
                <OptionPicker names={p.optionNames} variants={p.variants} choice={choice} />
              </div>
            )}

            {/* Desktop: quantity and the buttons sit with the price. */}
            {buying && (
              <div className="hidden flex-col gap-4 lg:flex">
                {p.orderable && !soldOut && (
                  <div className="flex items-center gap-4">
                    <span className="text-body-sm font-medium text-ink">Quantity</span>
                    <QuantityStepper value={quantity} onChange={(n) => setQuantity(Math.max(1, Math.min(n, max ?? n)))} max={max} />
                  </div>
                )}
                <div className="flex gap-2">
                  <Button variant="primary" size="lg" icon={buyIcon} className="flex-1" onClick={addToCart} disabled={addDisabled}>
                    {addLabel}
                  </Button>
                  <Button size="lg" icon={Icons.messages} loading={messaging} onClick={messageShop}>
                    Message
                  </Button>
                  <IconButton icon={Icons.saveProduct} label={saved ? "Remove from saved" : "Save"} pressed={saved} onClick={save} variant="filled" className="h-12 w-12" />
                </div>
              </div>
            )}
            {detail.isOwner && (
              <Banner tone="info" title="This is your product" actions={<Button size="sm" href="/shop/products">Manage products</Button>}>
                Buyers see this page when they open it from the feed, search or a shared link.
              </Banner>
            )}
            {otherRole && !detail.isOwner && (
              <p className="m-0 text-caption text-ink-muted">You&rsquo;re signed in as a {otherRole === "admin" ? "admin" : "shop"}, so ordering is off here.</p>
            )}

            <ShopRow shop={shop} />
            <PickupCard shop={shop} note={p.pickupNote} />
          </div>
        </div>

        <div className="flex flex-col gap-6 px-4 lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start lg:gap-8 lg:px-0">
          <div className="flex flex-col gap-6">
            <section className="flex flex-col gap-2" aria-labelledby="about-item">
              <h2 id="about-item" className="m-0 text-title-sm text-ink">
                About this item
              </h2>
              <p className="m-0 whitespace-pre-line text-body text-ink">{p.description}</p>
            </section>
            <div className="lg:hidden">
              <Facts product={p} />
            </div>
            <section className="flex flex-col gap-2" aria-labelledby="item-reviews">
              <h2 id="item-reviews" className="m-0 text-title-sm text-ink">
                Reviews
              </h2>
              <div className="rounded-[var(--radius-lg)] border border-line bg-surface p-4">
                <Reviews
                  productId={p.id}
                  limit={5}
                  empty={
                    <div className="flex items-center gap-3">
                      <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-fill-muted text-ink-muted">
                        <Icons.rating className="pk-ico" aria-hidden />
                      </span>
                      <p className="m-0 text-body-sm text-ink-muted">No reviews yet. Buyers can review after they collect.</p>
                    </div>
                  }
                />
              </div>
            </section>
          </div>
          <div className="hidden lg:block">
            <Facts product={p} />
          </div>
        </div>

        {more.length > 0 && (
          <section className="flex flex-col gap-3 px-4 lg:px-0" aria-labelledby="more-from-shop">
            <div className="flex items-center justify-between gap-3">
              <h2 id="more-from-shop" className="m-0 truncate text-title-sm text-ink">
                More from {shop.name}
              </h2>
              <Link href={`/s/${shop.id}`} className="flex h-11 flex-none items-center text-body-sm font-semibold text-ink-brand">
                See all
              </Link>
            </div>
            <DiscoverProductGrid products={more} className="lg:grid-cols-4" />
          </section>
        )}
      </div>

      {buying && (
        <div className="pk-actionbar">
          <IconButton icon={Icons.messages} label={`Message ${shop.name}`} variant="filled" className="h-12 w-12 flex-none" onClick={messageShop} />
          <Button variant="primary" size="lg" icon={buyIcon} className="flex-1" onClick={addToCart} disabled={addDisabled}>
            {addDisabled ? addLabel : `${addLabel} · ${formatMoney(price * quantity)}`}
          </Button>
        </div>
      )}
      {viewing !== null && (
        <ImageViewerModal isOpen onClose={() => setViewing(null)} images={p.photos} initialIndex={viewing} alt={p.name} />
      )}
    </div>
  );
}

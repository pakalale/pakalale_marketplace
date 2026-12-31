"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { joinPageMemory, useKept } from "@/lib/pageMemory";
import { Icons } from "@/components/icons";
import { categoryIcon } from "@/components/discover/shared";
import { designOf, itemSummary, paymentPlan, stepOf, stepsOf } from "@/components/orders/buyerShared";
import { Avatar, Button, IconButton, Picture, RailSection, Skeleton, colourFor, discountLabel, orderStatusLabel, showToast } from "@/components/pk";
import { Countdown } from "@/components/pk/Countdown";
import type { BuyerOrder } from "@/lib/buyerOrders";
import type { DiscoverProduct } from "@/lib/discover";
import { formatEndsAt, formatMoney, plural } from "@/lib/format";
import { marketImage } from "@/lib/marketImages";
import { photoLook } from "@/lib/photoShape";
import { productHref } from "@/lib/productLink";
import { cn } from "@/lib/utils";
import { savedItemFrom, useWishlistStore } from "@/store/wishlistStore";

/* ---------------------------------------------------------------- Data */

// One request per address for the whole page: several sections read the same
// lists (markets show on the phone strip and the desktop rail).
const requests = new Map<string, Promise<unknown>>();
joinPageMemory({ forget: () => requests.clear(), refresh: () => requests.clear() });

function load<T>(url: string): Promise<T | null> {
  let request = requests.get(url);
  if (!request) {
    request = fetch(url).then((res) => (res.ok ? res.json() : null)).catch(() => null);
    requests.set(url, request);
    // Kept for a minute, so coming back to Home doesn't ask again at once.
    setTimeout(() => requests.delete(url), 60_000);
  }
  return request as Promise<T | null>;
}

/** undefined while loading, null when it failed. */
function useHomeData<T>(url: string | null): T | null | undefined {
  const [data, setData] = useKept<T | null | undefined>(`home:${url ?? ""}`, undefined);
  useEffect(() => {
    if (!url) return;
    let active = true;
    // A refresh that fails leaves what is already showing.
    void load<T>(url).then((fresh) => active && setData((old) => fresh ?? old ?? null));
    return () => {
      active = false;
    };
  }, [url, setData]);
  return url ? data : undefined;
}

export interface HomeMarket {
  name: string;
  slug: string;
  image: string | null;
  shopCount: number;
  status: string | null;
  open: boolean;
  uniqueVisitors?: number;
  onlineVisitors?: number;
}

export const useMarkets = () => useHomeData<{ markets: HomeMarket[] }>("/api/discover/rail")?.markets;
export const useCategories = (enabled = true) =>
  useHomeData<{ categories: { name: string; slug: string; productCount: number }[] }>(enabled ? "/api/discover/categories" : null)?.categories;
const usePromotions = () => useHomeData<{ products: DiscoverProduct[] }>("/api/discover/products?deals=1&sort=ending&limit=8")?.products;
export const useCustomerHome = (signedIn: boolean) =>
  useHomeData<{ order: BuyerOrder | null; following: { id: string; name: string; logo: string | null; hasNew: boolean }[] }>(signedIn ? "/api/customer/home" : null);

/* ---------------------------------------------------------------- Pieces */

/** A section title with "See all" at the right, 16px in on phones. */
function Heading({ id, title, icon, href, className }: { id?: string; title: string; icon?: ReactNode; href?: string; className?: string }) {
  return (
    <div className={cn("flex items-center justify-between gap-3 px-4", className)}>
      <h2 id={id} className="m-0 flex items-center gap-2 text-body font-extrabold text-ink">
        {icon}
        {title}
      </h2>
      {href && (
        <Link href={href} className="relative text-body-sm font-bold text-ink-brand after:absolute after:-inset-3 after:content-['']">
          See all
        </Link>
      )}
    </div>
  );
}

/** "Good evening, Dee": quiet, the feed is the point. */
export function Greeting({ name, className }: { name: string; className?: string }) {
  // The hour on this device; empty on the server, so it never mismatches.
  const part = useSyncExternalStore(
    () => () => undefined,
    () => {
      const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lusaka", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
      return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
    },
    () => "",
  );
  return <p className={cn("m-0 min-h-5 text-body-sm font-semibold text-ink-muted", className)}>{part && `${part}${name ? `, ${name}` : ""}`}</p>;
}

/* ---------------------------------------------------------------- Welcome */

const WELCOME_KEY = "pakalale-welcome-dismissed";
const welcomeListeners = new Set<() => void>();

/**
 * The welcome slides. The pictures are square with their words painted in, so
 * each says which part to keep when the slider crops it.
 */
const WELCOME_SLIDES = [
  { src: "/landing/landing%20page_1.jpeg", focus: "50% 69%" },
  { src: "/landing/landing%20page_2.jpeg", focus: "50% 58%" },
  { src: "/landing/landing%20page_3.jpeg", focus: "50% 9%" },
  { src: "/landing/landing%20page_4.jpeg", focus: "50% 12%" },
  { src: "/landing/landing%20page_5.jpeg", focus: "50% 77%" },
  { src: "/landing/landing%20page_6.jpeg", focus: "50% 67%" },
];

/** Logged out: what Pakalale is, and the two ways in. "Not now" hides it on this device. */
export function WelcomeCard() {
  const dismissed = useSyncExternalStore(
    (fn) => {
      welcomeListeners.add(fn);
      return () => welcomeListeners.delete(fn);
    },
    () => localStorage.getItem(WELCOME_KEY) === "1",
    // Hidden during the server render, so it never flashes for people who closed it.
    () => true,
  );

  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const touchEndX = useRef<number | null>(null);

  useEffect(() => {
    if (dismissed || paused) return;
    // Restarted on every change, so a slide someone picked stays its full time.
    const id = setTimeout(() => setCurrent((c) => (c + 1) % WELCOME_SLIDES.length), 4000);
    return () => clearTimeout(id);
  }, [dismissed, paused, current]);

  if (dismissed) return null;

  return (
    <section className="pk-welcome pk-anim-fade relative overflow-hidden" aria-label="Welcome">
      <div
        className="relative w-full overflow-hidden rounded-[var(--radius-lg)] bg-fill-muted touch-pan-y"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onTouchStart={(e) => {
          touchStartX.current = e.targetTouches[0].clientX;
          touchEndX.current = null;
          setPaused(true);
        }}
        onTouchMove={(e) => {
          touchEndX.current = e.targetTouches[0].clientX;
        }}
        onTouchEnd={() => {
          if (touchStartX.current !== null && touchEndX.current !== null) {
            const diff = touchStartX.current - touchEndX.current;
            if (Math.abs(diff) > 50) {
              if (diff > 0) setCurrent((c) => (c + 1) % WELCOME_SLIDES.length);
              else setCurrent((c) => (c - 1 + WELCOME_SLIDES.length) % WELCOME_SLIDES.length);
            }
          }
          touchStartX.current = null;
          touchEndX.current = null;
          setPaused(false);
        }}
      >
        <div className="relative aspect-[5/3] w-full lg:max-w-xl lg:mx-auto">
          <div
            className="flex h-full w-full transition-transform duration-700 ease-in-out"
            style={{ transform: `translateX(-${current * 100}%)` }}
          >
            {WELCOME_SLIDES.map(({ src, focus }, i) => (
              <img
                key={src}
                src={src}
                alt=""
                aria-hidden
                loading={i === 0 ? "eager" : "lazy"}
                className="h-full w-full flex-shrink-0 object-cover"
                style={{ objectPosition: focus }}
              />
            ))}
          </div>
        </div>
      </div>
      {/* Under the picture: the words in some slides run along the bottom. */}
      <div className="flex justify-center gap-1.5">
        {WELCOME_SLIDES.map((_, i) => (
          <button
            key={i}
            type="button"
            onClick={() => setCurrent(i)}
            aria-label={`Go to image ${i + 1}`}
            className={cn("size-2 rounded-full transition", i === current ? "bg-ink-brand" : "bg-line-strong/50 hover:bg-line-strong")}
          />
        ))}
      </div>
      <div className="flex items-center gap-2 px-1">
        <Button href="/signup" variant="primary" size="lg" className="min-w-0 flex-1 px-2">
          Create account
        </Button>
        <Button href="/markets" variant="secondary" size="lg" className="min-w-0 flex-1 px-2">
          Browse markets
        </Button>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Categories */

/** Phones: a row of category tiles (desktop has them in the sidebar). */
export function CategoryRow() {
  const categories = useCategories();
  if (categories === null || categories?.length === 0) return null;
  return (
    <nav aria-label="Categories" className="pk-hscroll pk-cats">
      {categories
        ? categories.map((c) => {
            const Icon = categoryIcon(c.slug);
            return (
              <Link key={c.slug} href={`/c/${c.slug}`} className="pk-cat" aria-label={c.name}>
                <span className="pk-tile pk-tile-lg">
                  <Icon aria-hidden />
                </span>
                <span className="pk-cat-name">{c.name.split(/ and | & /)[0]}</span>
              </Link>
            );
          })
        : Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="size-[52px] flex-none rounded-[16px]" />)}
    </nav>
  );
}

/* ---------------------------------------------------------------- Markets */

function MarketStatus({ m }: { m: HomeMarket }) {
  return (
    <span className="pk-market-status">
      <span className={cn("pk-status-dot", m.open && "pk-status-dot-on")} aria-hidden />
      <span className="truncate">{[plural(m.shopCount, "shop"), m.uniqueVisitors ? plural(m.uniqueVisitors, "visitor") : null, m.onlineVisitors ? `${m.onlineVisitors} online` : null, m.status].filter(Boolean).join(" · ")}</span>
    </span>
  );
}

function MarketPhoto({ m, className }: { m: HomeMarket; className?: string }) {
  // Markets without a photo get their own colour and the market icon.
  const image = marketImage(m.slug, m.image);
  return image ? (
    <Picture src={image} alt="" crop="16:9" sizes="150px" className={className} />
  ) : (
    <span className={cn("pk-market-colour", className)} style={{ background: colourFor(m.name) }}>
      <Icons.shop aria-hidden />
    </span>
  );
}

/** Phones: markets as cards in a sideways strip, the next one peeking in. */
export function MarketStrip() {
  const markets = useMarkets();
  if (markets === null || markets?.length === 0) return null;
  return (
    <section aria-labelledby="markets-strip" className="flex flex-col gap-3">
      <Heading id="markets-strip" title="Markets near you" href="/markets" />
      <div className="pk-hscroll">
        {markets
          ? markets.map((m) => (
              <Link key={m.slug} href={`/markets/${m.slug}`} className="pk-market-card">
                <MarketPhoto m={m} className="pk-market-card-photo" />
                <span className="flex min-w-0 flex-col gap-0.5 p-3">
                  <span className="truncate text-body-sm font-bold text-ink">
                    {m.name}
                  </span>
                  <MarketStatus m={m} />
                </span>
              </Link>
            ))
          : Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-[140px] w-[150px] flex-none rounded-[var(--radius-lg)]" />)}
      </div>
    </section>
  );
}

/** Desktop rail: markets as a list. */
export function MarketList() {
  const markets = useMarkets();
  if (markets === null || markets?.length === 0) return null;
  return (
    <RailSection title="Markets near you" icon={<Icons.marketLocation className="pk-ico-sm text-primary" aria-hidden />} action={<SeeAll href="/markets" />}>
      <ul className="pk-rail-list">
        {markets
          ? markets.slice(0, 4).map((m) => (
              <li key={m.slug}>
                <Link href={`/markets/${m.slug}`} className="pk-rail-row">
                  <MarketPhoto m={m} className="pk-rail-thumb" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-body font-bold text-ink">{m.name}</span>
                    <MarketStatus m={m} />
                  </span>
                  <Icons.open className="pk-ico-sm flex-none text-ink-muted" aria-hidden />
                </Link>
              </li>
            ))
          : Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="my-2 h-11 rounded-[var(--radius-md)]" />)}
      </ul>
    </RailSection>
  );
}

function SeeAll({ href }: { href: string }) {
  return (
    <Link href={href} className="text-body-sm font-bold text-ink-brand">
      See all
    </Link>
  );
}

/* ---------------------------------------------------------------- Deals */

/** Saves a promotion without opening it. Sits beside the card's link, not inside it. */
function SaveHeart({ d, variant, className }: { d: DiscoverProduct; variant?: "float"; className?: string }) {
  const saved = useWishlistStore((s) => s.items.some((item) => item.id === d.id));
  const toggle = useWishlistStore((s) => s.toggle);
  return (
    <IconButton
      icon={Icons.saveProduct}
      variant={variant}
      label={saved ? `Remove ${d.name} from saved` : `Save ${d.name}`}
      pressed={saved}
      onClick={() => showToast(toggle(savedItemFrom(d)) ? "Saved" : "Removed from Saved")}
      className={className}
    />
  );
}

/** Phones, in the feed: promotions ending first, as a sideways strip with auto-scroll. */
export function PromotionsStrip() {
  const deals = usePromotions();
  const stripRef = useRef<HTMLDivElement>(null);
  const [isScrolling, setIsScrolling] = useState(false);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setTimeout(() => setIsScrolling(true), 5000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!isScrolling || touched || !stripRef.current) return;
    const scrollStep = 220;
    let target = stripRef.current.scrollLeft;
    const step = () => {
      const el = stripRef.current;
      if (!el) return;
      const maxScroll = el.scrollWidth - el.clientWidth;
      target += scrollStep;
      if (target >= maxScroll) {
        target = 0;
      }
      el.scrollTo({ left: target, behavior: "smooth" });
    };
    const id = setInterval(step, 3000);
    return () => clearInterval(id);
  }, [isScrolling, touched]);

  if (!deals?.length) return null;
  return (
    <section aria-labelledby="deals-strip" className="pk-feed-insert flex flex-col gap-3 py-4">
      <Heading id="deals-strip" title="Promotions ending soon" icon={<img src="/promo.gif" alt="Promotions" className="pk-ico-sm text-primary" aria-hidden />} href="/promotions" />
      {/* Once someone touches the strip it stops moving, so a heart never slides from under a thumb. */}
      <div className="pk-hscroll" ref={stripRef} onPointerDown={() => setTouched(true)} onFocus={() => setTouched(true)}>
        {deals.map((d) => (
          <div key={d.id} className="relative">
            <Link href={productHref(d)} className="pk-deal-card">
              <span className="relative block">
                <Picture src={d.photo} alt={d.name} sizes="150px" className="pk-deal-photo" {...photoLook(d.photoDetails?.[0], "15:13")} />
                {d.wasPrice && <span className="pk-pill pk-pill-sale absolute left-2 top-2">{discountLabel(d.price, d.wasPrice)}</span>}
              </span>
              <span className="truncate text-label-sm text-ink">{d.name}</span>
              <DealPrice d={d} />
              {d.endsAt && <span className="pk-pill pk-pill-sale"><Countdown endsAt={d.endsAt} /></span>}
            </Link>
            <SaveHeart d={d} variant="float" className="absolute right-2 top-2" />
          </div>
        ))}
      </div>
    </section>
  );
}

function DealPrice({ d }: { d: DiscoverProduct }) {
  return (
    <span className="flex items-baseline gap-1.5">
      <span className="pk-price">{formatMoney(d.price)}</span>
      {d.wasPrice && (
        <span className="pk-price-was">
          <span className="sr-only">was </span>
          {formatMoney(d.wasPrice)}
        </span>
      )}
    </span>
  );
}

/** Desktop rail: the same deals as a list. */
export function PromotionsList() {
  const deals = usePromotions();
  if (!deals?.length) return null;
  return (
    <RailSection title="Promotions ending soon" icon={<img src="/promo.gif" alt="Promotions" className="pk-ico-sm text-primary" aria-hidden />} action={<SeeAll href="/promotions" />}>
      <ul className="pk-rail-list">
        {deals.slice(0, 4).map((d) => (
          <li key={d.id} className="flex items-center gap-1">
            <Link href={productHref(d)} className="pk-rail-row min-w-0 flex-1">
              <Picture src={d.photo} alt="" sizes="44px" className="pk-rail-thumb" {...photoLook(d.photoDetails?.[0], "1:1")} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-body-sm text-ink">{d.name}</span>
                <DealPrice d={d} />
              </span>
              {d.endsAt && <span className="pk-pill flex-none"><Countdown endsAt={d.endsAt} /></span>}
            </Link>
            <SaveHeart d={d} className="-mr-2 flex-none" />
          </li>
        ))}
      </ul>
    </RailSection>
  );
}

/* ---------------------------------------------------------------- Order */

/** The order still on its way: where it is, on four steps. Hidden when there is none. */
export function OrderCard({ order, className }: { order: BuyerOrder; className?: string }) {
  const status = designOf(order);
  const steps = stepsOf(order);
  const step = stepOf(order);
  const summary = itemSummary(order);
  const ready = status === "ready" || status === "at_shop";
  return (
    <section className={cn("pk-home-card flex flex-col gap-3", className)} aria-labelledby="order-card">
      <div className="flex items-center gap-2">
        <span className={cn("pk-status-dot", ready ? "pk-status-dot-on" : "pk-status-dot-wait")} aria-hidden />
        <h2 id="order-card" className="m-0 flex-1 text-body font-extrabold text-ink">
          {orderStatusLabel(status)}
        </h2>
        <Link href={`/customer/orders/${order.id}`} className="relative text-body-sm font-bold text-ink-brand after:absolute after:-inset-3 after:content-['']">
          Track
        </Link>
      </div>
      <div className="flex items-center gap-3">
        <span className="size-[52px] flex-none overflow-hidden rounded-[14px]">
          <Picture src={order.items[0]?.photo} alt="" crop="1:1" sizes="52px" className="h-full" />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-body font-bold text-ink">
            {summary.name} · {formatMoney(order.total)}
          </span>
          <span className="truncate text-caption text-ink-muted">{[order.shop.name, order.shop.marketName, order.method === "pickup" ? paymentPlan(order) : null].filter(Boolean).join(" · ")}</span>
        </span>
      </div>
      <ol className="pk-steps" aria-label={`Step ${step + 1} of ${steps.length}`}>
        {steps.map((s, i) => (
          <li key={s.label} className={cn(i <= step && "pk-step-done")} aria-current={i === step ? "step" : undefined}>
            <span aria-hidden />
            {s.label}
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ---------------------------------------------------------------- Following */

/** Phones: shops you follow, a yellow ring on those that posted lately. */
export function FollowingRow({ shops }: { shops: { id: string; name: string; logo: string | null; hasNew: boolean }[] }) {
  if (shops.length === 0) return null;
  return (
    <section className="pk-home-card flex flex-col gap-3 px-0" aria-labelledby="following-row">
      <Heading id="following-row" title="Shops you follow" href="/shops" />
      <div className="pk-hscroll">
        {shops.map((s) => (
          <Link key={s.id} href={`/s/${s.id}`} className="pk-follow" aria-label={s.hasNew ? `${s.name}, new posts` : s.name}>
            <span className={cn("pk-follow-ring", s.hasNew && "pk-follow-ring-new")}>
              <Avatar name={s.name} src={s.logo} kind="shop" />
            </span>
            <span className="pk-follow-name">{s.name}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- In the feed */

/** Logged out, after the second post on phones. */
export function SaveForLater() {
  return (
    <div className="pk-feed-insert flex items-center gap-3 px-4 py-4">
      <span className="pk-tile">
        <Icons.savePost aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body font-extrabold text-ink">Save it for later</span>
        <span className="text-caption text-ink-muted">Sign in to save products, message shops and track pickups.</span>
      </span>
      <Link href="/login" className="relative flex-none text-body-sm font-bold text-ink-brand after:absolute after:-inset-3 after:content-['']">
        Sign in
      </Link>
    </div>
  );
}

/** The end of the feed: a check, one line, one next step. */
export function FeedEnd({ text, action }: { text: string; action: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 pb-10 pt-8 text-center">
      <span className="pk-tile pk-tile-round mb-1">
        <Icons.success aria-hidden />
      </span>
      <p className="m-0 text-body font-extrabold text-ink">You&rsquo;re all caught up</p>
      <p className="m-0 max-w-[280px] text-body-sm text-ink-muted">{text}</p>
      <div className="mt-2">{action}</div>
    </div>
  );
}

"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useKept } from "@/lib/pageMemory";
import { cdnLoader } from "@/lib/cdnImage";
import { marketImage } from "@/lib/marketImages";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Banner, Button, EmptyState, IconButton, Rating, SheetOrDialog, ShopCard, Skeleton, Tabs } from "@/components/pk";
import { Icons } from "@/components/icons";
import { HomeFeed } from "@/components/home/HomeFeed";
import type { DiscoverProduct } from "@/lib/discover";
import { plural } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";
import { DiscoverProductGrid, ProductBrowser } from "./ProductBrowser";
import { DesktopBar, directionsUrl, shareLink, useFollowShops, useSignedInCustomer } from "./shared";

const MarketsMap = dynamic(() => import("./MarketsMap"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-fill-muted" />,
});

interface MarketData {
  market: {
    id: string;
    slug: string;
    name: string;
    description: string | null;
    image: string | null;
    place: string | null;
    hours: string | null;
    status: { label: string; tone: "success" | "warning" | "muted" } | null;
    lat: number | null;
    lng: number | null;
    rating: number | null;
    ratingCount: number;
    shopCount: number;
    productCount: number;
    uniqueVisitors?: number;
    onlineVisitors?: number;
    returningVisitors?: number;
  };
  shops: { id: string; ownerId: string; name: string; logo: string | null; verified: boolean; categories: string | null; productCount: number; isNew: boolean; following: boolean }[];
  popular: DiscoverProduct[];
}

type Tab = "shops" | "products" | "posts";
const TABS: Tab[] = ["shops", "products", "posts"];
const TONE: Record<string, string> = { success: "text-success", warning: "text-warning", muted: "text-ink-muted" };

/** The market's photo, or the picture placeholder the design shows while it has none. */
function MarketPhoto({ src, slug, className, priority }: { src: string | null; slug?: string; className?: string; priority?: boolean }) {
  const image = marketImage(slug, src);
  return (
    <div className={`relative grid place-items-center overflow-hidden bg-fill-muted text-ink-disabled ${className ?? ""}`}>
      {image ? (
        <Image
          src={image}
          loader={cdnLoader(image)}
          alt=""
          fill
          sizes="(min-width: 1024px) 360px, 100vw"
          className="object-cover"
          priority={priority}
          unoptimized={true}
        />
      ) : (
        <Icons.photos className="h-7 w-7" aria-hidden />
      )}
    </div>
  );
}

export function MarketView({ slug }: { slug: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const signedIn = useSignedInCustomer();
  const isGuest = useAuthStore((s) => !s.isAuthenticated);
  const follow = useFollowShops();
  const [data, setData] = useKept<MarketData | null>(`market:${slug}`, null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [mapOpen, setMapOpen] = useState(false);

  const requested = params.get("tab");
  const tab: Tab = TABS.includes(requested as Tab) ? (requested as Tab) : "shops";
  const setTab = (next: Tab) => {
    const q = new URLSearchParams(params.toString());
    if (next === "shops") q.delete("tab");
    else q.set("tab", next);
    const s = q.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  };

  useEffect(() => {
    let active = true;
    fetch(`/api/discover/markets/${encodeURIComponent(slug)}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((d: MarketData) => {
        if (!active) return;
        setData(d);
        setFailed(false);
        // Browsing a market is recorded as interest, never as a visit (privacy rule of the old page).
        void fetch("/api/locations/activity", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ locationSlug: d.market.slug, activityType: "location_visit", presenceType: "browsing_context" }),
        }).catch(() => {});
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [slug, attempt, setData]);

  const back = () => (window.history.length > 1 ? router.back() : router.replace("/markets"));
  const m = data?.market;
  const hasPin = m?.lat != null && m?.lng != null;
  const share = () => m && void shareLink(m.name, `/markets/${m.slug}`);

  if (failed && !data) {
    return (
      <>
        <DesktopBar />
        <div className="flex flex-col gap-4 p-4 lg:p-6">
          <IconButton icon={Icons.back} label="Back" onClick={back} className="lg:hidden" />
          <Banner tone="danger" title="This market didn't load" actions={<Button size="sm" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>}>
            Check your connection, then try again.
          </Banner>
        </div>
      </>
    );
  }

  const meta = m && (
    <>
      <p className="m-0 text-caption text-ink-muted">
        {[
          m.place,
          m.status && (
            <span key="status" className={TONE[m.status.tone]}>
              {m.status.label}
            </span>
          ),
          m.hours,
        ]
          .filter(Boolean)
          .flatMap((part, i) => (i === 0 ? [part] : [" · ", part]))}
      </p>
      <p className="m-0 flex flex-wrap items-center gap-x-1 text-caption text-ink-muted">
        <span>
          {plural(m.shopCount, "shop")} · {plural(m.productCount, "product")}
          {m.uniqueVisitors ? ` · ${plural(m.uniqueVisitors, "visitor")}` : ""}
          {m.onlineVisitors ? ` · ${plural(m.onlineVisitors, "online", "online")}` : ""}
        </span>
        {m.rating !== null && (
          <>
            <span aria-hidden>·</span>
            <Rating score={m.rating} count={m.ratingCount} />
          </>
        )}
      </p>
    </>
  );

  const directions = hasPin ? (
    <Button href={directionsUrl(m!.lat!, m!.lng!)} external icon={Icons.directions} className="flex-1 lg:flex-none">
      Directions
    </Button>
  ) : null;

  return (
    <>
      <DesktopBar />
      {/* Phone: the market's photo with back and share floating on it. */}
      <div className="relative lg:hidden">
        <MarketPhoto src={m?.image ?? null} slug={m?.slug} className="h-[220px] w-full" priority />
        <div className="absolute inset-x-0 top-0 flex justify-between p-3">
          <IconButton icon={Icons.back} label="Back" onClick={back} className="bg-surface shadow-sm" />
          {m && <IconButton icon={Icons.share} label="Share market" onClick={share} className="bg-surface shadow-sm" />}
        </div>
      </div>

      <div className="flex flex-col gap-4 pb-6 lg:gap-5 lg:px-6 lg:pt-6">
        {!m ? (
          <div className="flex flex-col gap-3 px-4 pt-4 lg:px-0 lg:pt-0" aria-busy>
            <Skeleton className="hidden h-[272px] rounded-[var(--radius-lg)] lg:block" />
            <Skeleton className="h-7 w-48 lg:hidden" />
            <Skeleton className="h-4 w-64 lg:hidden" />
            <Skeleton className="h-11 lg:hidden" />
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-[66px] rounded-[var(--radius-lg)]" />
            ))}
          </div>
        ) : (
          <>
            <section className="pk-anim-fade flex flex-col gap-3 px-4 pt-4 lg:flex-row lg:gap-0 lg:overflow-hidden lg:rounded-[var(--radius-lg)] lg:border lg:border-line lg:bg-surface lg:p-0">
              <MarketPhoto src={m.image} slug={m.slug} className="hidden min-h-[272px] w-[360px] flex-none lg:grid" priority />
              <div className="flex flex-col gap-1 lg:flex-1 lg:p-6">
                <h1 className="m-0 text-title font-bold text-ink lg:text-headline">{m.name}</h1>
                {meta}
                {m.description && <p className="m-0 mt-3 hidden max-w-[60ch] text-body text-ink-muted lg:block">{m.description}</p>}
                <div className="mt-3 flex gap-2 lg:mt-5">
                  {directions}
                  {hasPin && (
                    <Button icon={Icons.map} onClick={() => setMapOpen(true)} className="flex-1 lg:hidden">
                      Map
                    </Button>
                  )}
                  <Button icon={Icons.share} onClick={share} className="hidden lg:inline-flex">
                    Share
                  </Button>
                </div>
              </div>
            </section>

            {data.shops.length === 0 ? (
              <EmptyState
                icon={Icons.markets}
                title="No shops here yet"
                action={
                  isGuest ? (
                    <Button href="/sell" variant="brand">
                      Sell here
                    </Button>
                  ) : (
                    <Button href="/markets">See other markets</Button>
                  )
                }
              >
                {isGuest ? "Open the first shop in this market." : "When a shop opens here, it shows on this page."}
              </EmptyState>
            ) : (
              <>
                <Tabs<Tab>
                  label={`${m.name} sections`}
                  className="bg-surface px-4 lg:bg-transparent lg:px-0"
                  value={tab}
                  onChange={setTab}
                  options={[
                    { value: "shops", label: "Shops", count: m.shopCount },
                    { value: "products", label: "Products", count: m.productCount },
                    { value: "posts", label: "Posts" },
                  ]}
                />

                {tab === "shops" && (
                  <div className="flex flex-col gap-6 px-4 lg:px-0">
                    <div className="pk-stagger grid grid-cols-1 gap-3 lg:grid-cols-3 lg:gap-4">
                      {data.shops.map((s, i) => (
                        <div key={s.id} style={{ ["--i" as string]: i }}>
                          <ShopCard
                            className="h-full"
                            shop={{
                              name: s.name,
                              logo: s.logo,
                              verified: s.verified,
                              productCount: s.productCount,
                              meta: [s.categories, s.productCount ? plural(s.productCount, "product") : s.isNew ? "New shop" : "No products yet"],
                              href: `/s/${s.id}`,
                            }}
                            following={follow.isFollowing(s)}
                            onFollow={() => void follow.toggle(s)}
                          />
                        </div>
                      ))}
                    </div>
                    {data.popular.length > 0 && (
                      <section className="hidden flex-col gap-3 lg:flex" aria-labelledby="popular-here">
                        <h2 id="popular-here" className="m-0 text-title-sm font-semibold text-ink">
                          Popular here
                        </h2>
                        <DiscoverProductGrid products={data.popular} className="lg:grid-cols-4" />
                      </section>
                    )}
                  </div>
                )}

                {tab === "products" && (
                  <ProductBrowser
                    base={{ market: m.slug }}
                    sorts={["newest", "price_asc", "price_desc"]}
                    filterChips={false}
                    summary={(r) => plural(r.total, "product")}
                    head={({ summary, sort }) => (
                      <div className="hidden items-center justify-between lg:flex">
                        <p className="m-0 text-caption text-ink-muted">{summary ?? ""}</p>
                        {sort}
                      </div>
                    )}
                    empty={
                      <EmptyState icon={Icons.products} title="Nothing listed yet">
                        When shops here add products, they show up on this page.
                      </EmptyState>
                    }
                  />
                )}

                {tab === "posts" && (
                  <div className="lg:max-w-[640px]">
                    <HomeFeed
                      signedIn={signedIn}
                      profileBase={signedIn ? "/customer/profile" : null}
                      marketsHref="/markets"
                      scope={{ locationId: m.slug, emptyTitle: "No posts yet", emptyText: `When shops in ${m.name} post what they have today, it shows here.` }}
                    />
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>

      {hasPin && (
        <SheetOrDialog open={mapOpen} onOpenChange={setMapOpen} title={m!.name} wide>
          <div className="h-[50vh] max-h-[420px] min-h-[280px] overflow-hidden rounded-[var(--radius-md)]">
            {mapOpen && <MarketsMap points={[{ slug: m!.slug, name: m!.name, lat: m!.lat!, lng: m!.lng! }]} />}
          </div>
        </SheetOrDialog>
      )}
    </>
  );
}

"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useKept } from "@/lib/pageMemory";
import { Icons } from "@/components/icons";
import { Banner, Button, EmptyState, IconButton, ShellColumns, Skeleton, TopBar, TopBarDesktop } from "@/components/pk";
import { HomeFeed } from "@/components/home/HomeFeed";
import { FeedEnd } from "@/components/home/HomeSections";
import { AdminBanner } from "@/components/discover/shared";
import { useHydrated } from "@/hooks/useHydrated";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { useNotificationStore } from "@/store/notificationStore";
import { ShopComposer, type ComposeKind } from "./ShopComposer";
import { useOwnShop, type OwnShopInfo } from "./useOwnShop";
import { NeedsCard, SalesCard, SetupCard, ShopPostBox, StatTiles, TrendingCard, type SetupStep, type ShopHomeData } from "./ShopHomeSections";

function greeting(name: string) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lusaka", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  const part = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  return name ? `${part}, ${name}` : part;
}

const today = () => formatDate(new Date());

export function Change({ value, suffix }: { value: number | null; suffix?: string }) {
  if (value === null) return <span className="text-caption text-ink-muted">{suffix ?? " "}</span>;
  return (
    <span className="text-caption">
      <span className={cn("font-medium", value >= 0 ? "text-success" : "text-danger")}>
        {value >= 0 ? "+" : ""}
        {value}%
      </span>
      {suffix && <span className="text-ink-muted"> {suffix}</span>}
    </span>
  );
}

export function Stat({ label, value, sub, href, className }: { label: React.ReactNode; value: string; sub: React.ReactNode; href?: string; className?: string }) {
  const body = (
    <>
      <span className="text-caption text-ink-muted">{label}</span>
      <span className="text-stat text-ink">{value}</span>
      <span className="min-h-4 text-caption text-ink-muted">{sub}</span>
    </>
  );
  const cls = cn("flex min-w-0 flex-col gap-0.5 rounded-[var(--radius-lg)] border border-line bg-surface px-3 py-3 lg:px-4", href && "hover:bg-fill-hover", className);
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** The desktop bar on shop pages: search, View my shop, the bell and New post. */
export function ShopDesktopBar({ shop, onNewPost }: { shop: OwnShopInfo | null | undefined; onNewPost?: () => void }) {
  const router = useRouter();
  const mounted = useHydrated();
  const unread = useNotificationStore((s) => s.unreadCount);
  const [q, setQ] = useState("");
  // On the order pages it finds orders and buyers; everywhere else, products.
  const onOrders = (usePathname() ?? "").startsWith("/shop/orders");
  const target = onOrders ? "/shop/orders" : "/shop/products";
  const hint = onOrders ? "Search your orders and buyers" : "Search your products";
  return (
    <TopBarDesktop
        search={
          <form
            role="search"
            className="flex-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (q.trim()) router.push(`${target}?search=${encodeURIComponent(q.trim())}`);
            }}
          >
            <label className="pk-search max-w-[480px]">
              <Icons.search className="pk-ico flex-none" aria-hidden />
              <input type="search" aria-label={hint} placeholder={hint} value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
          </form>
        }
        actions={
          <>
            {shop && (
              <Button variant="ghost" icon={Icons.shop} href={`/s/${shop.id}`}>
                View my shop
              </Button>
            )}
            <IconButton icon={Icons.notifications} label="Notifications" count={mounted ? unread : 0} href="/shop/notifications" />
            {/* Away from the shop home, New post opens the composer there. */}
            {(onNewPost || shop) && (
              <Button variant="primary" icon={Icons.add} onClick={onNewPost} href={onNewPost ? undefined : "/shop?post=arrival"} className="ml-2">
                New post
              </Button>
            )}
          </>
        }
      />
  );
}

export function ShopHome() {
  const router = useRouter();
  const params = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const shop = useOwnShop(user?.id);
  const mounted = useHydrated();
  const unread = useNotificationStore((s) => s.unreadCount);
  const [data, setData] = useKept<ShopHomeData | null>("shop-home", null);
  const [state, setState] = useState<"loading" | "ready" | "error" | "none">(data ? "ready" : "loading");
  const [attempt, setAttempt] = useState(0);
  const [feedKey, setFeedKey] = useState(0);
  const [composer, setComposer] = useState<ComposeKind | "choose" | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/shop/home", { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 404) return null;
        if (!r.ok) throw new Error("home");
        return (await r.json()) as ShopHomeData;
      })
      .then((d) => {
        if (!active) return;
        setData(d);
        setState(d ? "ready" : "none");
      })
      .catch(() => active && setState((s) => (s === "ready" ? s : "error")));
    return () => {
      active = false;
    };
  }, [attempt, setData]);

  // Links such as the setup checklist's "Make your first promotion" open the composer.
  const asked = params.get("post");
  const askedKind = asked === "arrival" || asked === "promotion" || asked === "featured" || asked === "post" ? asked : null;
  const [handled, setHandled] = useState<string | null>(null);
  if (askedKind && handled !== askedKind) {
    setHandled(askedKind);
    setComposer(askedKind);
  }
  useEffect(() => {
    if (askedKind) router.replace("/shop", { scroll: false });
  }, [askedKind, router]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const posted = () => {
    reload();
    setFeedKey((k) => k + 1);
  };
  // The promotion step opens the composer here instead of leaving the page.
  const onStep = (step: SetupStep) => {
    if (step.key !== "promotion") return false;
    setComposer("promotion");
    return true;
  };

  const name = data?.shop.name ?? shop?.name ?? "";
  const market = data?.shop.marketName ?? shop?.marketName ?? null;
  const hours = data?.shop.hours;

  const phoneBar = (
    <TopBar
      actions={
        <div className="flex items-center gap-2">
          <IconButton icon={Icons.search} label="Search products" href="/shop/products" variant="filled" />
          <IconButton icon={Icons.add} label="New post" onClick={() => setComposer("choose")} variant="filled" />
          <IconButton icon={Icons.notifications} label="Notifications" count={mounted ? unread : 0} href="/shop/notifications" variant="filled" />
        </div>
      }
    />
  );

  if (state === "none") {
    return (
      <>
        {phoneBar}
        <ShopDesktopBar shop={shop} />
        <ShellColumns className="pt-6">
          <EmptyState icon={Icons.shop} title="Open your shop" action={<Button variant="primary" href="/shop/open">Open my shop</Button>}>
            Add your shop&rsquo;s name and market, and buyers can start ordering.
          </EmptyState>
        </ShellColumns>
      </>
    );
  }

  const greetingBlock = (
    <div className="flex flex-col gap-0.5 px-2.5 pt-2.5 lg:px-1 lg:pt-0">
      <h1 className="m-0 text-title text-ink lg:text-headline">{greeting(data?.shop.ownerFirstName ?? user?.firstName ?? "")}</h1>
      <p className="m-0 text-body-sm text-ink-muted">
        {today()}
        {hours ? ` · ${hours.label}` : ""}
      </p>
    </div>
  );

  const loadingCards = (
    <div className="flex flex-col gap-1.5 px-1.5 lg:gap-4 lg:px-0" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-[220px] rounded-[var(--radius-lg)]" />
      <Skeleton className="h-[110px] rounded-[var(--radius-lg)]" />
    </div>
  );

  const errorBanner = (
    <Banner tone="danger" title="Your shop home didn't load" actions={<Button size="sm" onClick={() => { setState("loading"); reload(); }}>Try again</Button>}>
      Check your connection, then try again.
    </Banner>
  );

  const rail = (
    <>
      {greetingBlock}
      {state === "error" ? errorBanner : !data ? loadingCards : (
        <>
          <SalesCard data={data} className="pk-rail-section" />
          <NeedsCard needs={data.needs} className="pk-rail-section" />
          <StatTiles data={data} />
          <SetupCard setup={data.setup} onStep={onStep} className="pk-rail-section" />
          <TrendingCard rows={data.trending} market={market} className="pk-rail-section" />
        </>
      )}
    </>
  );

  return (
    <>
      {phoneBar}
      <ShopDesktopBar shop={shop} onNewPost={() => setComposer("choose")} />
      <ShellColumns className="lg:pt-6" rail={rail}>
        <div className="flex flex-col gap-1.5 pt-1.5 lg:gap-5 lg:pt-0">
          {/* Phones: the shop's numbers sit above the feed; desktop has them in the rail. */}
          <div className="flex flex-col gap-1.5 lg:hidden">
            {greetingBlock}
            {state === "error" ? <div className="px-1.5">{errorBanner}</div> : !data ? loadingCards : (
              <>
                <SalesCard data={data} className="mx-1.5" />
                <NeedsCard needs={data.needs} className="mx-1.5" />
                <StatTiles data={data} />
                <SetupCard setup={data.setup} onStep={onStep} className="mx-1.5" />
              </>
            )}
          </div>
          <AdminBanner className="mx-1.5 lg:mx-0" />
          {name && <ShopPostBox name={name} logo={data?.shop.logo ?? shop?.logo ?? null} market={market} onOpen={setComposer} />}
          <HomeFeed
            signedIn
            profileBase="/shop/profile"
            marketsHref="/markets"
            refreshKey={feedKey}
            afterSecond={data && data.trending.length > 0 ? <TrendingCard rows={data.trending} market={market} className="pk-feed-insert lg:hidden" /> : undefined}
            end={<FeedEnd text="Post something new to keep your shop in front of buyers." action={<Button variant="primary" onClick={() => setComposer("choose")}>Create a post</Button>} />}
          />
        </div>
      </ShellColumns>
      {(data || shop) && (
        <ShopComposer
          shop={shop ?? { id: data!.shop.id, name: data!.shop.name, logo: data!.shop.logo, verified: data!.shop.verified, status: "", marketName: data!.shop.marketName }}
          open={composer}
          onClose={() => setComposer(null)}
          onPosted={posted}
          featured={data?.featured ?? { activeUntil: null, nextAt: null }}
        />
      )}
    </>
  );
}

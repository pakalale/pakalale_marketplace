"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type ElementType } from "react";
import { Icons } from "@/components/icons";
import {
  Avatar,
  Banner,
  Button,
  CountBadge,
  EmptyState,
  FeedPost,
  FeedPostSkeleton,
  IconButton,
  RailSection,
  ShellColumns,
  Skeleton,
  TopBarDesktop,
} from "@/components/pk";
import { toCard, usePostActions, type ApiPost, type PostState } from "@/components/home/HomeFeed";
import { useHydrated } from "@/hooks/useHydrated";
import { formatDate, formatMoney, formatNumber, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { useNotificationStore } from "@/store/notificationStore";
import { ShopComposer, type ComposeKind } from "./ShopComposer";
import { useOwnShop, type OwnShopInfo } from "./useOwnShop";

interface NeedItem {
  kind: "orders" | "messages" | "soldout" | "looking";
  title: string;
  text: string;
  at: string;
  href: string;
  urgent: boolean;
}

interface HomeData {
  shop: { id: string; name: string; logo: string | null; verified: boolean; marketName: string | null; hours: { label: string; tone: "success" | "warning" | "muted" } | null; ownerFirstName: string };
  stats: { salesToday: number; ordersToday: number; newOrders: number; views: number; viewsChange: number | null; salesWeek: number; salesWeekChange: number | null };
  today: { online: { count: number; total: number }; walkIn: { count: number; total: number } };
  needs: NeedItem[];
  setup: { done: number; total: number; next: string | null; steps: { key: string; label: string; done: boolean; href: string }[] };
  featured: { activeUntil: string | null; nextAt: string | null };
  lastPost: { id: string; stats: { seenBy: number; openedProduct: number | null; orders: number | null } | null } | null;
}

const NEED_LOOK: Record<NeedItem["kind"], { icon: ElementType; tint: string }> = {
  orders: { icon: Icons.ordersShop, tint: "bg-warning-soft text-warning" },
  messages: { icon: Icons.messages, tint: "bg-brand-soft text-ink-brand" },
  soldout: { icon: Icons.warning, tint: "bg-fill-muted text-ink-muted" },
  looking: { icon: Icons.search, tint: "bg-info-soft text-info" },
};

/** "4 min" for the last hour, "Today" later today, then the weekday or date. */
function since(at: string) {
  const mins = Math.floor((Date.now() - new Date(at).getTime()) / 60_000);
  if (mins < 1) return "Now";
  if (mins < 60) return `${mins} min`;
  if (formatRelative(at).endsWith("h")) return "Today";
  return formatRelative(at);
}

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
            <IconButton icon={Icons.notifications} label="Notifications" href="/shop/notifications" dot={mounted && unread > 0} />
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
  const [data, setData] = useState<HomeData | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error" | "none">("loading");
  const [attempt, setAttempt] = useState(0);
  const [post, setPost] = useState<PostState | null>(null);
  const [composer, setComposer] = useState<ComposeKind | "choose" | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/shop/home", { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 404) return null;
        if (!r.ok) throw new Error("home");
        return (await r.json()) as HomeData;
      })
      .then((d) => {
        if (!active) return;
        setData(d);
        setState(d ? "ready" : "none");
      })
      .catch(() => active && setState("error"));
    return () => {
      active = false;
    };
  }, [attempt]);

  const lastId = data?.lastPost?.id;
  useEffect(() => {
    if (!lastId) return;
    let active = true;
    fetch(`/api/feed/v2?view=home&id=${lastId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("post"))))
      .then((d: { posts: ApiPost[] }) => {
        const found = d.posts[0];
        if (active && found) setPost({ ...found, liked: Boolean(user?.id && found.likedBy.includes(user.id)) });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [lastId, user?.id]);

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
  const patch = (_id: string, change: Partial<PostState>) => setPost((p) => (p ? { ...p, ...change } : p));
  const { like, save, share, menuFor, deleteDialog } = usePostActions({ signedIn: true, patch, onDeleted: () => { setPost(null); reload(); } });

  const s = data?.stats;
  const name = data?.shop.name ?? shop?.name ?? "";
  const hours = data?.shop.hours;

  const phoneBar = (
    <header className="pk-topbar pk-shell-mobile-only gap-3">
      <Avatar name={name || "Shop"} src={data?.shop.logo ?? shop?.logo} kind="shop" size="md" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body font-semibold text-ink">{name || " "}</span>
        <span className="truncate text-caption text-ink-muted">
          {[data?.shop.marketName ?? shop?.marketName].filter(Boolean).join("")}
          {hours && (
            <>
              {" · "}
              <span className={cn(hours.tone === "success" ? "text-success" : hours.tone === "warning" ? "text-warning" : "text-ink-muted")}>{hours.label}</span>
            </>
          )}
        </span>
      </div>
      {shop && <IconButton icon={Icons.shop} label="View my shop" href={`/s/${shop.id}`} />}
      <IconButton icon={Icons.notifications} label="Notifications" href="/shop/notifications" dot={mounted && unread > 0} />
    </header>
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

  const setup = data?.setup;
  const nextStep = setup?.steps.find((x) => !x.done);
  const setupCard = setup && setup.done < setup.total && (
    <section className="flex flex-col gap-2 rounded-[var(--radius-lg)] border border-line bg-surface p-4" aria-labelledby="setup-title">
      <div className="flex items-center justify-between gap-2">
        <h2 id="setup-title" className="m-0 text-body font-semibold text-ink">
          Finish setting up
        </h2>
        {nextStep && (
          <Link
            href={nextStep.href}
            onClick={(e) => {
              if (nextStep.key === "promotion") {
                e.preventDefault();
                setComposer("promotion");
              }
            }}
            className="relative text-body-sm font-semibold text-ink-brand after:absolute after:-inset-3 after:content-['']"
          >
            Continue
          </Link>
        )}
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-fill-muted" role="progressbar" aria-valuemin={0} aria-valuemax={setup.total} aria-valuenow={setup.done} aria-label="Setup progress">
        <div className="h-full rounded-full bg-success" style={{ width: `${(setup.done / setup.total) * 100}%` }} />
      </div>
      <span className="text-caption text-ink-muted">
        {setup.done} of {setup.total} done
      </span>
      {setup.next && <p className="m-0 text-body-sm text-ink-muted">Next: {setup.next}</p>}
    </section>
  );

  const rail = data && (
    <>
      <RailSection title="Today’s sales">
        <dl className="m-0 flex flex-col gap-2 text-body-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-ink-muted">Pakalale orders ({data.today.online.count})</dt>
            <dd className="m-0 font-medium text-ink">{formatMoney(data.today.online.total)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-ink-muted">Walk-in ({data.today.walkIn.count})</dt>
            <dd className="m-0 font-medium text-ink">{formatMoney(data.today.walkIn.total)}</dd>
          </div>
          <div className="flex justify-between gap-3 border-t border-line pt-2 text-body">
            <dt className="font-semibold text-ink">Total</dt>
            <dd className="m-0 font-semibold text-ink">{formatMoney(data.stats.salesToday)}</dd>
          </div>
        </dl>
        <Button icon={Icons.salesBook} href="/shop/sales" block>
          Open sales book
        </Button>
      </RailSection>
      {setupCard}
    </>
  );

  return (
    <>
      {phoneBar}
      <ShopDesktopBar shop={shop} onNewPost={() => setComposer("arrival")} />
      <ShellColumns className="lg:pt-6" rail={rail || undefined}>
        {/* ShellColumns zeroes its padding below lg, so the phone gap lives here. */}
        <div className="flex flex-col gap-3 px-4 pb-6 pt-3 lg:gap-4 lg:px-0 lg:pt-0">
          <div className="hidden flex-col gap-1 lg:flex">
            <h1 className="m-0 text-headline text-ink">{greeting(data?.shop.ownerFirstName ?? user?.firstName ?? "")}</h1>
            <p className="m-0 text-body-sm text-ink-muted">
              {today()}
              {data && hours ? ` · ${data.shop.name} is ${hours.label.charAt(0).toLowerCase()}${hours.label.slice(1)}` : ""}
            </p>
          </div>

          {state === "error" ? (
            <Banner tone="danger" title="Your shop home didn't load" actions={<Button size="sm" onClick={() => { setState("loading"); reload(); }}>Try again</Button>}>
              Check your connection, then try again.
            </Banner>
          ) : !s ? (
            <div className="grid grid-cols-3 gap-2 lg:grid-cols-4 lg:gap-3" aria-busy="true" aria-label="Loading">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className={cn("h-[88px] rounded-[var(--radius-lg)]", i === 3 && "hidden lg:block")} />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2 lg:grid-cols-4 lg:gap-3">
              <Stat label="Sales today" value={formatMoney(s.salesToday)} sub="so far" href="/shop/sales" />
              <Stat label={<><span className="lg:hidden">Orders</span><span className="hidden lg:inline">Orders today</span></>} value={formatNumber(s.ordersToday)} sub={s.newOrders ? `${s.newOrders} new` : "today"} href="/shop/orders" />
              <Stat label="Shop views" value={formatNumber(s.views)} sub={<Change value={s.viewsChange} suffix={s.viewsChange === null ? "last 7 days" : undefined} />} href="/shop/analytics" />
              <Stat label="Sales this week" value={formatMoney(s.salesWeek)} sub={<Change value={s.salesWeekChange} suffix="last 7 days" />} href="/shop/analytics" className="hidden lg:flex" />
            </div>
          )}

          {data && (
            <section className="overflow-hidden rounded-[var(--radius-lg)] border border-line bg-surface" aria-labelledby="needs-title">
              <h2 id="needs-title" className="m-0 flex items-center gap-2 px-4 pb-1 pt-4 text-body font-semibold text-ink">
                Needs you now
                {data.needs.length > 0 && <CountBadge count={data.needs.length} className="static" />}
              </h2>
              {data.needs.length === 0 ? (
                <p className="m-0 px-4 pb-4 pt-1 text-body-sm text-ink-muted">Nothing is waiting on you. New orders and messages show here first.</p>
              ) : (
                <ul className="m-0 list-none p-0">
                  {data.needs.map((n, i) => {
                    const look = NEED_LOOK[n.kind];
                    return (
                      <li key={n.kind} className={cn(i > 0 && "border-t border-line")}>
                        <Link href={n.href} className="flex items-start gap-3 px-4 py-3 hover:bg-fill-hover">
                          <span className={cn("grid size-10 flex-none place-items-center rounded-full", look.tint)}>
                            <look.icon className="pk-ico" aria-hidden />
                          </span>
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="text-body font-semibold text-ink">{n.title}</span>
                            <span className="text-body-sm text-ink-muted">{n.text}</span>
                          </span>
                          <span className="flex flex-none flex-col items-end gap-2">
                            <span className="text-caption text-ink-muted">{since(n.at)}</span>
                            {n.urgent && <span className="size-2 rounded-full bg-[var(--badge-count)]" aria-label="Waiting for you" />}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {data && (
            <section className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4" aria-label="Post something">
              <div className="flex items-center gap-3">
                <Avatar name={name} src={data.shop.logo} kind="shop" size="md" />
                <button type="button" onClick={() => setComposer("choose")} className="min-h-11 min-w-0 flex-1 truncate rounded-full bg-fill-muted px-4 text-left text-body text-ink-muted hover:bg-fill-hover">
                  Share something new
                </button>
                <IconButton icon={Icons.photos} label="Post a photo" onClick={() => setComposer("post")} />
              </div>
              <div className="-mx-4 -mb-1.5 -mt-1.5 flex gap-2 overflow-x-auto px-4 pb-2.5 pt-1.5 [scrollbar-width:none]">
                <Button size="sm" icon={Icons.newArrival} onClick={() => setComposer("arrival")} className="flex-none">
                  New arrival
                </Button>
                <Button size="sm" icon={Icons.promo} onClick={() => setComposer("promotion")} className="flex-none">
                  Promotion
                </Button>
                <Button size="sm" icon={Icons.featured} onClick={() => setComposer("featured")} className="flex-none">
                  Featured
                </Button>
              </div>
            </section>
          )}

          {data && <div className="xl:hidden">{setupCard}</div>}

          {data?.lastPost && (
            <section className="-mx-4 flex flex-col gap-3 sm:mx-0" aria-labelledby="last-post">
              <h2 id="last-post" className="m-0 px-4 text-body font-semibold text-ink sm:px-0">
                Your last post
              </h2>
              {post ? (
                <div className="overflow-hidden bg-surface sm:rounded-[var(--radius-lg)] sm:border sm:border-line">
                  <FeedPost
                    post={toCard(post, null)}
                    liked={post.liked}
                    saved={post.saved}
                    className="!border-0 sm:!rounded-none"
                    onLike={() => void like(post)}
                    onComment={() => router.push(`/post/${post.id}`)}
                    onShare={() => void share(post)}
                    onSave={() => void save(post)}
                    menu={menuFor(post)}
                    likesHref={`/post/${post.id}/likes`}
                  />
                  {data.lastPost.stats && (
                    <dl className="m-0 grid grid-cols-3 gap-3 border-t border-line px-4 py-3">
                      <PostStat label="Seen by" value={data.lastPost.stats.seenBy} />
                      {data.lastPost.stats.openedProduct !== null && <PostStat label="Opened product" value={data.lastPost.stats.openedProduct} />}
                      {data.lastPost.stats.orders !== null && <PostStat label="Orders" value={data.lastPost.stats.orders} />}
                    </dl>
                  )}
                </div>
              ) : (
                <FeedPostSkeleton />
              )}
            </section>
          )}
        </div>
      </ShellColumns>
      {deleteDialog}
      {(data || shop) && (
        <ShopComposer
          shop={shop ?? { id: data!.shop.id, name: data!.shop.name, logo: data!.shop.logo, verified: data!.shop.verified, status: "", marketName: data!.shop.marketName }}
          open={composer}
          onClose={() => setComposer(null)}
          onPosted={reload}
          featured={data?.featured ?? { activeUntil: null, nextAt: null }}
        />
      )}
    </>
  );
}

function PostStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex min-w-0 flex-col-reverse">
      <dt className="text-caption text-ink-muted">{label}</dt>
      <dd className="m-0 text-body font-semibold text-ink">{formatNumber(value)}</dd>
    </div>
  );
}

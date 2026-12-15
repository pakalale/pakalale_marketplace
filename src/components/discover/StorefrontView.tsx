"use client";

import Image from "next/image";
import { Star } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Avatar, Banner, Button, Chip, ChipRow, EmptyState, IconButton, ListRowSkeleton, Rating, Skeleton, Tabs, TopBar, VerifiedTick, useIsWide } from "@/components/pk";
import { Icons } from "@/components/icons";
import { HomeFeed } from "@/components/home/HomeFeed";
import { createChat } from "@/hooks/useApi";
import { formatDate, plural } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";
import { useSignInPrompt } from "@/store/signInPromptStore";
import { ProductBrowser } from "./ProductBrowser";
import { DesktopBar, directionsUrl, shareLink, useFollowShops, useSignedInCustomer } from "./shared";

interface Shop {
  id: string;
  ownerId: string;
  name: string;
  description: string | null;
  verified: boolean;
  logo: string | null;
  cover: string | null;
  market: { name: string; slug: string } | null;
  category: string | null;
  status: { label: string; tone: "success" | "warning" | "muted" } | null;
  hours: string | null;
  trading: boolean;
  productCount: number;
  followerCount: number;
  postCount: number;
  rating: number | null;
  reviewCount: number;
  address: string | null;
  lat: number | null;
  lng: number | null;
  hasPhone: boolean;
  phone: string | null;
  payment: string | null;
  following: boolean;
}

interface Review {
  id: string;
  customerName: string;
  customerAvatar?: string;
  productName?: string;
  rating: number;
  comment: string | null;
  createdAt: string;
}

type Tab = "products" | "posts" | "reviews" | "about";
const TONE: Record<string, string> = { success: "text-success", warning: "text-warning", muted: "text-ink-muted" };

function Stars({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value} out of 5`}>
      {Array.from({ length: 5 }, (_, i) => (
        <Star key={i} className={`h-3.5 w-3.5 ${i < value ? "fill-[var(--mustard)] text-[var(--mustard)]" : "text-line-strong"}`} aria-hidden />
      ))}
    </span>
  );
}

/** The shop's reviews, newest first. Only customers who collected an order can leave one. */
function Reviews({ shopId, limit, compact }: { shopId: string; limit: number; compact?: boolean }) {
  const [data, setData] = useState<{ reviews: Review[]; total: number } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    fetch(`/api/reviews?shopId=${shopId}&limit=${limit}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((d) => active && setData(d))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [shopId, limit]);

  if (failed) return <p className="m-0 text-body-sm text-ink-muted">Reviews didn&rsquo;t load. Try again later.</p>;
  if (!data)
    return (
      <div aria-busy>
        <ListRowSkeleton />
        <ListRowSkeleton />
      </div>
    );
  if (data.reviews.length === 0) return <p className="m-0 text-body-sm text-ink-muted">No reviews yet. Reviews appear after a completed pickup.</p>;
  return (
    <ul className="m-0 flex list-none flex-col gap-4 p-0">
      {data.reviews.map((r) => (
        <li key={r.id} className="flex gap-3">
          {!compact && <Avatar name={r.customerName} src={r.customerAvatar} size="md" />}
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-x-2 text-caption text-ink-muted">
              <span className="font-semibold text-ink">{r.customerName}</span>
              <Stars value={r.rating} />
              <span>{formatDate(r.createdAt)}</span>
            </div>
            {r.productName && <span className="text-caption text-ink-muted">Bought {r.productName}</span>}
            {r.comment && <p className="m-0 text-body-sm text-ink">{r.comment}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}

function AboutRow({ icon: Icon, children }: { icon: typeof Icons.time; children: ReactNode }) {
  return (
    <li className="flex items-start gap-2 text-body-sm text-ink">
      <Icon className="pk-ico mt-0.5 flex-none text-ink-muted" aria-hidden />
      <span>{children}</span>
    </li>
  );
}

function About({ shop }: { shop: Shop }) {
  const rows = [
    shop.address && (
      <AboutRow key="a" icon={Icons.marketLocation}>
        {[shop.address, shop.market?.name].filter((v, i, all) => v && all.indexOf(v) === i).join(", ")}
      </AboutRow>
    ),
    !shop.address && shop.market && (
      <AboutRow key="m" icon={Icons.marketLocation}>
        <Link href={`/markets/${shop.market.slug}`} className="text-ink underline">
          {shop.market.name}
        </Link>
      </AboutRow>
    ),
    shop.hours && (
      <AboutRow key="h" icon={Icons.time}>
        {shop.hours}
      </AboutRow>
    ),
    shop.payment && (
      <AboutRow key="p" icon={Icons.cash}>
        {shop.payment}
      </AboutRow>
    ),
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-3">
      {shop.description ? <p className="m-0 text-body-sm text-ink">{shop.description}</p> : <p className="m-0 text-body-sm text-ink-muted">This shop hasn&rsquo;t written about itself yet.</p>}
      {rows.length > 0 && <ul className="m-0 flex list-none flex-col gap-2 p-0">{rows}</ul>}
      {shop.lat != null && shop.lng != null && (
        <Button href={directionsUrl(shop.lat, shop.lng)} external size="sm" icon={Icons.directions} className="self-start">
          Directions
        </Button>
      )}
    </div>
  );
}

export function StorefrontView({ shopId }: { shopId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const signedIn = useSignedInCustomer();
  const userId = useAuthStore((s) => s.user?.id);
  const askToSignIn = useSignInPrompt((s) => s.open);
  const follow = useFollowShops();
  const [data, setData] = useState<{ shop: Shop; categories: { slug: string; name: string; count: number }[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [messaging, setMessaging] = useState(false);
  const tracked = useRef(false);

  // On desktop About is the card beside the products, not a tab.
  const desktop = useIsWide("(min-width: 1024px)");
  const requested = params.get("tab");
  const asked: Tab = (["products", "posts", "reviews", "about"] as Tab[]).includes(requested as Tab) ? (requested as Tab) : "products";
  const tab: Tab = asked === "about" && desktop ? "products" : asked;
  const category = params.get("category") ?? "";
  const setParam = (key: string, value: string | null) => {
    const q = new URLSearchParams(params.toString());
    if (value) q.set(key, value);
    else q.delete(key);
    const s = q.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  };

  useEffect(() => {
    let active = true;
    fetch(`/api/discover/shops/${shopId}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((d) => {
        if (!active) return;
        setData(d);
        setFailed(false);
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
    // Signing in changes what the shop answer holds (phone, following).
  }, [shopId, attempt, userId]);

  useEffect(() => {
    if (!data || tracked.current) return;
    tracked.current = true;
    void fetch("/api/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "shop_view", targetId: shopId }) }).catch(() => {});
  }, [data, shopId]);

  const message = async (shop: Shop) => {
    if (!signedIn || !userId) {
      askToSignIn({ title: "Sign in to message shops", description: `Ask ${shop.name} about a product before you order.`, onSignedIn: () => `/s/${shop.id}` });
      return;
    }
    setMessaging(true);
    try {
      // Carry on an existing conversation rather than start a second one.
      const chats = await fetch(`/api/chat?userId=${userId}`).then((r) => (r.ok ? r.json() : { chats: [] }));
      const existing = (chats.chats ?? []).find((c: { participants: { id: string }[] }) => c.participants.some((p) => p.id === shop.ownerId));
      const chatId = existing?.id ?? (await createChat({ type: "general", participants: [userId, shop.ownerId] }))?.chat?.id;
      router.push(chatId ? `/customer/chat?chatId=${chatId}` : "/customer/chat");
    } catch {
      setMessaging(false);
    }
  };

  const call = (shop: Shop) => {
    if (!signedIn) {
      askToSignIn({ title: "Sign in to call shops", description: `You'll come straight back to ${shop.name}.`, onSignedIn: () => `/s/${shop.id}` });
    }
  };

  if (failed && !data) {
    return (
      <>
        <TopBar title="Shop" backHref="/markets" />
        <DesktopBar />
        <div className="p-4 lg:p-6">
          <Banner tone="danger" title="This shop didn't load" actions={<Button size="sm" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>}>
            Check your connection, then try again.
          </Banner>
        </div>
      </>
    );
  }

  const shop = data?.shop;
  const following = shop ? follow.isFollowing(shop) : false;
  // The count moves with the button, before the server answers.
  const followers = shop ? shop.followerCount + (following === shop.following ? 0 : following ? 1 : -1) : 0;

  const header = shop && (
    <section className="pk-anim-fade overflow-hidden lg:rounded-[var(--radius-lg)] lg:border lg:border-line lg:bg-surface">
      <div className="relative h-[72px] bg-brand-soft lg:h-[96px]">
        {shop.cover && <Image src={shop.cover} alt="" fill sizes="(min-width: 1024px) 1200px, 100vw" className="object-cover" priority />}
      </div>
      <div className="flex flex-col gap-3 px-4 pb-4 lg:flex-row lg:items-end lg:gap-4 lg:px-6 lg:pb-5">
        <div className="relative z-[1] -mt-8 flex-none lg:-mt-10">
          <Avatar name={shop.name} src={shop.logo} kind="shop" size="xl" className="ring-4 ring-[var(--surface)]" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="m-0 flex items-center gap-1.5 text-title font-bold text-ink lg:text-headline">
            <span className="truncate">{shop.name}</span>
            {shop.verified && <VerifiedTick />}
          </h1>
          <p className="m-0 text-caption text-ink-muted">
            {[
              shop.category,
              shop.market && (
                <Link key="m" href={`/markets/${shop.market.slug}`} className="text-ink-muted hover:underline">
                  {shop.market.name}
                </Link>
              ),
              shop.status && (
                <span key="s" className={TONE[shop.status.tone]}>
                  {shop.status.label}
                </span>
              ),
            ]
              .filter(Boolean)
              .flatMap((part, i) => (i === 0 ? [part] : [" · ", part]))}
          </p>
          <p className="m-0 flex flex-wrap items-center gap-x-1 text-caption text-ink-muted">
            <span>{plural(shop.productCount, "product")}</span>
            {followers > 0 && <span>· {plural(followers, "follower")}</span>}
            {shop.reviewCount > 0 && (
              <>
                <span aria-hidden>·</span>
                <Rating score={shop.rating} count={shop.reviewCount} />
              </>
            )}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant={following ? "secondary" : "brand"} className="flex-1 lg:flex-none" aria-pressed={following} onClick={() => void follow.toggle(shop)}>
            {following ? "Following" : "Follow"}
          </Button>
          <Button icon={Icons.messages} className="flex-1 lg:flex-none" loading={messaging} onClick={() => void message(shop)}>
            Message
          </Button>
          {shop.hasPhone &&
            (shop.phone ? (
              <IconButton icon={Icons.call} label={`Call ${shop.name}`} href={`tel:${shop.phone}`} variant="filled" />
            ) : (
              <IconButton icon={Icons.call} label={`Call ${shop.name}`} variant="filled" onClick={() => call(shop)} />
            ))}
        </div>
      </div>
    </section>
  );

  const chips =
    data && data.categories.length > 1 ? (
      <ChipRow label="Categories in this shop" className="px-4 lg:px-0">
        <Chip selected={!category} onClick={() => setParam("category", null)}>
          All
        </Chip>
        {data.categories.map((c) => (
          <Chip key={c.slug} selected={category === c.slug} onClick={() => setParam("category", category === c.slug ? null : c.slug)}>
            {c.name}
          </Chip>
        ))}
      </ChipRow>
    ) : null;

  return (
    <>
      <TopBar
        title={shop?.name ?? "Shop"}
        backHref="/markets"
        actions={
          <>
            <IconButton icon={Icons.search} label="Search" href="/search" />
            {shop && <IconButton icon={Icons.share} label="Share shop" onClick={() => void shareLink(shop.name, `/s/${shop.id}`)} />}
          </>
        }
      />
      <DesktopBar />
      <div className="flex flex-col gap-4 pb-6 lg:gap-5 lg:px-6 lg:pt-6">
        {!shop ? (
          <div className="flex flex-col gap-3" aria-busy>
            <Skeleton className="h-[188px] lg:rounded-[var(--radius-lg)]" />
            <Skeleton className="mx-4 h-11 lg:mx-0" />
          </div>
        ) : (
          <>
            {header}
            {!shop.trading && (
              <Banner tone="warning" title="Not taking orders right now" className="mx-4 lg:mx-0">
                You can look around; ordering opens again when the shop is back.
              </Banner>
            )}
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
              <div className="flex min-w-0 flex-1 flex-col gap-3 lg:gap-4">
                <Tabs<Tab>
                  label={`${shop.name} sections`}
                  className="bg-surface px-4 lg:bg-transparent lg:px-0"
                  value={tab}
                  onChange={(t) => setParam("tab", t === "products" ? null : t)}
                  options={[
                    { value: "products", label: "Products", count: shop.productCount },
                    { value: "posts", label: "Posts", count: shop.postCount },
                    { value: "reviews", label: "Reviews" },
                    ...(desktop ? [] : [{ value: "about" as Tab, label: "About" }]),
                  ]}
                />
                {tab === "products" && (
                  <ProductBrowser
                    base={{ shop: shop.id, category: category || undefined }}
                    sorts={["newest", "price_asc", "price_desc"]}
                    filterChips={false}
                    columns={3}
                    summary={(r) => plural(r.total, "product")}
                    chips={chips}
                    head={({ summary, sort }) => (
                      <div className="hidden items-center justify-between lg:flex">
                        <p className="m-0 text-caption text-ink-muted">{summary ?? ""}</p>
                        {sort}
                      </div>
                    )}
                    empty={
                      <EmptyState icon={Icons.products} title={category ? "Nothing in this category" : "Nothing listed yet"}>
                        {category ? "Try All to see everything this shop sells." : `When ${shop.name} adds products, they show up here.`}
                      </EmptyState>
                    }
                  />
                )}
                {tab === "posts" && (
                  <HomeFeed
                    signedIn={signedIn}
                    profileBase={signedIn ? "/customer/profile" : null}
                    marketsHref="/markets"
                    scope={{ authorId: shop.ownerId, emptyTitle: "No posts yet", emptyText: `When ${shop.name} posts what's new, it shows here.` }}
                  />
                )}
                {tab === "reviews" && (
                  <div className="px-4 lg:px-0">
                    <Reviews shopId={shop.id} limit={20} />
                  </div>
                )}
                {tab === "about" && (
                  <div className="px-4 lg:hidden">
                    <About shop={shop} />
                  </div>
                )}
              </div>
              <aside className="hidden w-[320px] flex-none flex-col gap-4 lg:flex">
                <section className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4" aria-labelledby="about-shop">
                  <h2 id="about-shop" className="m-0 text-body font-semibold text-ink">
                    About
                  </h2>
                  <About shop={shop} />
                </section>
                {tab !== "reviews" && (
                  <section className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4" aria-labelledby="shop-reviews">
                    <h2 id="shop-reviews" className="m-0 text-body font-semibold text-ink">
                      Reviews
                    </h2>
                    <Reviews shopId={shop.id} limit={3} compact />
                    {shop.reviewCount > 3 && (
                      <Button size="sm" variant="ghost" className="self-start" onClick={() => setParam("tab", "reviews")}>
                        See all {shop.reviewCount} reviews
                      </Button>
                    )}
                  </section>
                )}
              </aside>
            </div>
          </>
        )}
      </div>
    </>
  );
}

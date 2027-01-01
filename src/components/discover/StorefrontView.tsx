"use client";

import Image from "next/image";
import { useKept } from "@/lib/pageMemory";
import { cdnLoader } from "@/lib/cdnImage";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Avatar, Banner, Button, Chip, ChipRow, EmptyState, IconButton, Rating, Skeleton, Tabs, TopBar, VerifiedTick, useIsWide } from "@/components/pk";
import { Icons } from "@/components/icons";
import { HomeFeed } from "@/components/home/HomeFeed";
import ImageViewerModal from "@/components/ImageViewerModal";
import { plural } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";
import { useSignInPrompt } from "@/store/signInPromptStore";
import { ProductBrowser } from "./ProductBrowser";
import { Reviews } from "./Reviews";
import { SearchInput } from "./SearchInput";
import { ShopSearchMiss } from "./ShopSearchMiss";
import { DesktopBar, directionsUrl, shareLink, useFollowShops, useMessageShop, useOtherRole, useSignedInCustomer } from "./shared";
import { ShopFollowers } from "./ShopFollowers";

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
  /** "Replies in about 1 hour", from real chat answers; null with too few. */
  replies: string | null;
  following: boolean;
  isOwner: boolean;
}

type Tab = "products" | "posts" | "reviews" | "about";
const TONE: Record<string, string> = { success: "text-success", warning: "text-warning", muted: "text-ink-muted" };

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

/** Focus straight from the tap, so phones open the keyboard. */
function focusBox(box: HTMLInputElement | null) {
  box?.focus({ preventScroll: true });
  box?.scrollIntoView({ block: "center" });
}

export function StorefrontView({ shopId }: { shopId: string }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const signedIn = useSignedInCustomer();
  const otherRole = useOtherRole();
  const userId = useAuthStore((s) => s.user?.id);
  const askToSignIn = useSignInPrompt((s) => s.open);
  const follow = useFollowShops();
  const [data, setData] = useKept<{ shop: Shop; categories: { slug: string; name: string; count: number }[] } | null>(`shop:${shopId}`, null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { messaging, message } = useMessageShop();
  const [viewingCover, setViewingCover] = useState<string | null>(null);
  const [followersOpen, setFollowersOpen] = useState(false);
  const tracked = useRef(false);

  // On desktop About is the card beside the products, not a tab.
  const desktop = useIsWide("(min-width: 1024px)");
  const requested = params.get("tab");
  const asked: Tab = (["products", "posts", "reviews", "about"] as Tab[]).includes(requested as Tab) ? (requested as Tab) : "products";
  const tab: Tab = asked === "about" && desktop ? "products" : asked;
  const category = params.get("category") ?? "";
  const q = (params.get("q") ?? "").trim();
  const searchBox = useRef<HTMLInputElement>(null);
  const [wantsSearch, setWantsSearch] = useState(false);
  // Tabs, categories and searches only change the address. The router would ask
  // the server for the page again first, and leave the tap waiting for it.
  const setParam = (key: string, value: string | null) => {
    const q = new URLSearchParams(window.location.search);
    if (value) q.set(key, value);
    else q.delete(key);
    const s = q.toString();
    window.history.replaceState(null, "", s ? `${pathname}?${s}` : pathname);
  };

  // A search looks through everything the shop sells, so it drops the category.
  // The first one is a step Back can undo; changing the words is not another step.
  const search = (words: string) => {
    if (words === q) return;
    const next = new URLSearchParams(window.location.search);
    next.delete("category");
    next.delete("tab");
    next.delete("sort");
    if (words) next.set("q", words);
    else next.delete("q");
    const s = next.toString();
    window.history[words && !q ? "pushState" : "replaceState"](null, "", s ? `${pathname}?${s}` : pathname);
  };
  const openSearch = () => {
    if (tab === "products") return focusBox(searchBox.current);
    setWantsSearch(true);
    setParam("tab", null);
  };
  useEffect(() => {
    if (!wantsSearch || tab !== "products" || !searchBox.current) return;
    focusBox(searchBox.current);
    setWantsSearch(false);
  }, [tab, wantsSearch]);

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
  }, [shopId, attempt, userId, setData]);

  useEffect(() => {
    if (!data || tracked.current) return;
    tracked.current = true;
    void fetch("/api/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "shop_view", targetId: shopId }) }).catch(() => {});
  }, [data, shopId]);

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
      <div className="relative h-[120px] bg-brand-soft lg:h-[160px]">
        {shop.cover && (
          <button type="button" onClick={() => setViewingCover(shop.cover)} className="absolute inset-0 z-10" aria-label="View cover image">
            <Image src={shop.cover} loader={cdnLoader(shop.cover)} alt="" fill sizes="(min-width: 1024px) 1200px, 100vw" className="object-cover" priority />
          </button>
        )}
      </div>
      <div className="flex flex-col gap-3 px-4 pb-4 lg:flex-row lg:items-end lg:gap-4 lg:px-6 lg:pb-5">
        <div className="relative z-20 -mt-12 flex-none lg:-mt-16">
          <button type="button" onClick={() => shop.logo && setViewingCover(shop.logo)} aria-label="View shop logo">
            <Avatar name={shop.name} src={shop.logo} kind="shop" size="xl" className="ring-4 ring-[var(--surface)]" />
          </button>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="m-0 flex items-center gap-1.5 text-title font-bold text-ink lg:text-headline">
            <span className="truncate">{shop.name}</span>
            {shop.verified && <VerifiedTick showLabel />}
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
            {followers > 0 && (
              <button type="button" className="text-inherit underline decoration-dotted underline-offset-2" onClick={() => setFollowersOpen(true)}>
                · {plural(followers, "follower")}
              </button>
            )}
            {shop.replies && <span>· {shop.replies}</span>}
            {shop.reviewCount > 0 && (
              <>
                <span aria-hidden>·</span>
                <Rating score={shop.rating} count={shop.reviewCount} />
              </>
            )}
          </p>
        </div>
        <div className="flex gap-2">
          {!shop.isOwner && otherRole !== "admin" && (
            <Button variant={following ? "secondary" : "brand"} className="flex-1 lg:flex-none" aria-pressed={following} onClick={() => void follow.toggle(shop)}>
              {following ? "Following" : "Follow"}
            </Button>
          )}
          {!shop.isOwner && !otherRole && (
            <Button icon={Icons.messages} className="flex-1 lg:flex-none" loading={messaging} onClick={() => void message(shop, `/s/${shop.id}`)}>
              Message
            </Button>
          )}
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
    data && !q && data.categories.length > 1 ? (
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
            {shop && shop.productCount > 0 ? <IconButton icon={Icons.search} label="Search in this shop" onClick={openSearch} /> : <IconButton icon={Icons.search} label="Search" href="/search" />}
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
                {tab === "products" && shop.productCount > 0 && (
                  <SearchInput
                    value={q}
                    onSubmit={search}
                    clearSubmits
                    inputRef={searchBox}
                    label={`Search in ${shop.name}`}
                    placeholder={`Search in ${shop.name}`}
                    className="flex px-4 lg:px-0"
                  />
                )}
                {tab === "products" && (
                  <ProductBrowser
                    base={{ shop: shop.id, category: category || undefined, q: q || undefined }}
                    sorts={q ? ["best", "newest", "price_asc", "price_desc"] : ["newest", "price_asc", "price_desc"]}
                    filterChips={false}
                    columns={3}
                    summary={(r) => (q ? `${plural(r.total, "product")} for "${r.corrected?.to ?? q}"` : plural(r.total, "product"))}
                    bareWhenEmpty={Boolean(q)}
                    chips={chips}
                    head={({ summary, sort }) => (
                      <div className="hidden items-center justify-between lg:flex">
                        <p className="m-0 text-caption text-ink-muted">{summary ?? ""}</p>
                        {sort}
                      </div>
                    )}
                    empty={q ? (
                      <ShopSearchMiss key={q} shop={shop} q={q} />
                    ) : (
                      <EmptyState icon={Icons.products} title={category ? "Nothing in this category" : "Nothing listed yet"}>
                        {category ? "Try All to see everything this shop sells." : `When ${shop.name} adds products, they show up here.`}
                      </EmptyState>
                    )}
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
      {shop && <ShopFollowers shopId={shop.id} shopName={shop.name} open={followersOpen} onOpenChange={setFollowersOpen} />}
      {viewingCover && (
        <ImageViewerModal isOpen onClose={() => setViewingCover(null)} images={[viewingCover]} alt={shop?.name ?? "Cover image"} />
      )}
    </>
  );
}

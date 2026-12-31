"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useDeviceWord } from "@/lib/deviceWord";
import { useKept } from "@/lib/pageMemory";
import { DiscoverProductGrid } from "@/components/discover/ProductBrowser";
import { DesktopBar, useFollowShops, useSignedInCustomer } from "@/components/discover/shared";
import { Icons } from "@/components/icons";
import { Avatar, Banner, Button, EmptyState, IconButton, Meta, Picture, ProductCardSkeleton, ProductGrid, Skeleton, Tabs, TopBar, VerifiedTick, showToast } from "@/components/pk";
import { useHydrated } from "@/hooks/useHydrated";
import type { ProductData } from "@/hooks/useApi";
import type { DiscoverProduct } from "@/lib/discover";
import { formatRelative } from "@/lib/format";
import { useWishlistStore } from "@/store/wishlistStore";

type Tab = "products" | "shops" | "posts";

interface SavedShop {
  id: string;
  name: string;
  logo: string | null;
  verified: boolean;
  marketName: string | null;
  category: string | null;
}
interface SavedPost {
  id: string;
  text: string;
  photo: string | null;
  by: string;
  postedAt: string;
}

/** A guest's hearts live in this browser only; show them as cards too. */
function fromLocal(p: ProductData): DiscoverProduct {
  const was = p.originalPrice && p.originalPrice > p.price ? p.originalPrice : null;
  return {
    id: p.id,
    slug: null,
    hasOptions: false,
    name: p.name,
    price: p.price,
    wasPrice: was,
    endsAt: null,
    stock: p.stock,
    isService: p.isService ?? false,
    bookable: p.bookable ?? false,
    pickupNote: null,
    photo: p.images?.[0] ?? null,
    photos: p.images ?? [],
    description: p.description,
    rating: p.rating || null,
    reviewCount: p.reviews ?? 0,
    shopId: typeof p.shopId === "object" ? p.shopId.id : String(p.shopId ?? ""),
    shopOwnerId: "",
    shopName: typeof p.shopId === "object" ? p.shopId.name : "",
    shopVerified: false,
    marketName: null,
    marketSlug: null,
    createdAt: p.createdAt,
    soldCount: 0,
  };
}

function ShopRow({ shop, following, onToggle }: { shop: SavedShop; following: boolean; onToggle: () => void }) {
  return (
    <div className="pk-row">
      <Link href={`/s/${shop.id}`} className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar name={shop.name} src={shop.logo} kind="shop" soft={!shop.verified} />
        <span className="pk-row-main">
          <span className="pk-row-title flex items-center gap-1">
            <span className="truncate">{shop.name}</span>
            {shop.verified && <VerifiedTick />}
          </span>
          <Meta items={[shop.marketName, shop.category]} className="pk-row-sub" />
        </span>
      </Link>
      <Button size="sm" icon={following ? Icons.success : Icons.add} onClick={onToggle} className="shrink-0" aria-pressed={following}>
        {following ? "Following" : "Follow"}
      </Button>
    </div>
  );
}

function PostRow({ post, onRemove }: { post: SavedPost; onRemove: () => void }) {
  return (
    <div className="pk-row items-start">
      <Link href={`/post/${post.id}`} className="flex min-w-0 flex-1 items-start gap-3">
        <Picture src={post.photo} alt="" sizes="56px" className="size-14 shrink-0 rounded-[var(--radius-sm)]" />
        <span className="pk-row-main">
          <span className="pk-row-title">{post.by}</span>
          <span className="line-clamp-2 text-body-sm text-ink-muted">{post.text || "Photo post"}</span>
          <span className="text-caption text-ink-muted">{formatRelative(post.postedAt)}</span>
        </span>
      </Link>
      <IconButton icon={Icons.savePost} label="Remove from Saved" pressed onClick={onRemove} />
    </div>
  );
}

/** Saved (Phase 4b): hearted products, shops you follow and saved posts. */
export function SavedView() {
  const device = useDeviceWord();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const tab = (["shops", "posts"].includes(search.get("tab") ?? "") ? search.get("tab") : "products") as Tab;
  const signedIn = useSignedInCustomer();
  const mounted = useHydrated();
  const hearts = useWishlistStore((s) => s.items);
  const { isFollowing, toggle } = useFollowShops();
  const [data, setData] = useKept<{ products: DiscoverProduct[]; shops: SavedShop[]; posts: SavedPost[] } | null | undefined>("saved", undefined);
  const [removedPosts, setRemovedPosts] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    fetch("/api/customer/saved")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => active && setData(d))
      .catch(() => active && setData((v) => v ?? null));
    return () => {
      active = false;
    };
  }, [signedIn, attempt, setData]);

  // Unhearting a card takes it off the page at once; the account follows.
  const heartIds = useMemo(() => new Set(hearts.map((h) => h.id)), [hearts]);
  const products = useMemo(() => {
    if (!mounted) return undefined;
    if (!signedIn) return hearts.map(fromLocal);
    return data ? data.products.filter((p) => heartIds.has(p.id)) : data === null ? [] : undefined;
  }, [mounted, signedIn, hearts, data, heartIds]);
  const shops = data?.shops ?? [];
  const posts = (data?.posts ?? []).filter((p) => !removedPosts.includes(p.id));

  const setTab = (t: Tab) => router.replace(t === "products" ? pathname : `${pathname}?tab=${t}`, { scroll: false });
  // Counts once they're known and not zero; the empty design shows plain tab names.
  const count = (n: number | undefined) => (!n || (signedIn && !data) ? "" : ` (${n})`);

  const removePost = async (id: string) => {
    setRemovedPosts((r) => [...r, id]);
    const res = await fetch(`/api/feed/${id}/save`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) {
      setRemovedPosts((r) => r.filter((x) => x !== id));
      showToast("Couldn't update. Try again.");
    } else {
      setData((d) => (d ? { ...d, posts: d.posts.filter((p) => p.id !== id) } : d));
      showToast("Removed from Saved");
    }
  };

  const signInPrompt = (what: string) => (
    <EmptyState icon={Icons.account} title={`Sign in to see ${what}`} action={<Button variant="primary" href={`/login?next=${encodeURIComponent("/customer/saved")}`}>Sign in</Button>} className="pt-16">
      Your saved things follow your account on every {device}.
    </EmptyState>
  );

  const nothingSaved = signedIn && data && products?.length === 0 && shops.length === 0 && posts.length === 0;

  const productsPanel =
    products === undefined ? (
      <ProductGrid>
        {Array.from({ length: 4 }, (_, i) => (
          <ProductCardSkeleton key={i} />
        ))}
      </ProductGrid>
    ) : products.length === 0 ? (
      <EmptyState icon={Icons.saveProduct} title="Nothing saved yet" action={<Button variant="primary" href="/promotions">Browse promotions</Button>} className="pt-16">
        Tap the heart on a product to keep it here. We&rsquo;ll tell you if the price drops.
      </EmptyState>
    ) : (
      <>
        {signedIn ? (
          <Banner tone="brand" icon={Icons.promo}>
            We tell you when a saved item drops in price or comes back in stock.
          </Banner>
        ) : (
          <Banner tone="brand" icon={Icons.account} actions={<Button size="sm" href="/login?next=%2Fcustomer%2Fsaved">Sign in</Button>}>
            Saved on this {device} only. Sign in to keep them and hear about price drops.
          </Banner>
        )}
        <DiscoverProductGrid products={products} />
      </>
    );

  const shopsPanel = !signedIn ? (
    signInPrompt("shops you follow")
  ) : !data ? (
    <Skeleton className="h-40 rounded-[var(--radius-lg)]" />
  ) : shops.length === 0 ? (
    <EmptyState icon={Icons.shop} title="No shops followed yet" action={<Button variant="primary" href="/shops">Find shops</Button>} className="pt-16">
      Follow a shop to see its new posts first in your feed.
    </EmptyState>
  ) : (
    <>
      <div className="pk-list -mx-4 bg-surface lg:mx-0 lg:overflow-hidden lg:rounded-[var(--radius-lg)] lg:border lg:border-line">
        {shops.map((s) => (
          <ShopRow key={s.id} shop={s} following={isFollowing({ id: s.id, following: true })} onToggle={() => void toggle({ id: s.id, name: s.name, following: true })} />
        ))}
      </div>
      <p className="m-0 text-body-sm text-ink-muted">New posts from shops you follow show first in your feed.</p>
    </>
  );

  const postsPanel = !signedIn ? (
    signInPrompt("saved posts")
  ) : !data ? (
    <Skeleton className="h-40 rounded-[var(--radius-lg)]" />
  ) : posts.length === 0 ? (
    <EmptyState icon={Icons.savePost} title="No saved posts" action={<Button variant="primary" href="/customer">Open the feed</Button>} className="pt-16">
      Tap the bookmark on a post to keep it here.
    </EmptyState>
  ) : (
    <div className="pk-list -mx-4 bg-surface lg:mx-0 lg:overflow-hidden lg:rounded-[var(--radius-lg)] lg:border lg:border-line">
      {posts.map((p) => (
        <PostRow key={p.id} post={p} onRemove={() => void removePost(p.id)} />
      ))}
    </div>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar title="Saved" backHref={signedIn ? "/customer" : "/"} />
      <DesktopBar />
      <div className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col gap-4 pb-8 lg:px-6 lg:pt-6">
        <h1 className="m-0 hidden text-headline font-bold lg:block">Saved</h1>
        {data === null && (
          <div className="px-4 pt-3 lg:px-0">
            <Banner tone="danger" title="We couldn't load what you saved" actions={<Button size="sm" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>}>
              Check your connection and try again.
            </Banner>
          </div>
        )}
        <Tabs
          label="Saved"
          className="px-4 lg:px-0"
          value={tab}
          onChange={setTab}
          options={[
            { value: "products", label: `Products${count(products?.length)}` },
            { value: "shops", label: `Shops${signedIn ? count(shops.length) : ""}` },
            { value: "posts", label: `Posts${signedIn ? count(posts.length) : ""}` },
          ]}
        />
        <div className="flex flex-col gap-4 px-4 lg:px-0" role="tabpanel">
          {nothingSaved && tab === "products" ? (
            productsPanel
          ) : tab === "products" ? (
            <>
              {productsPanel}
              {/* Desktop shows the shops you follow under the products, as the design does. */}
              {signedIn && shops.length > 0 && (
                <section className="hidden flex-col gap-3 lg:flex">
                  <h2 className="m-0 text-title-sm font-semibold">Shops you follow ({shops.length})</h2>
                  <div className="grid grid-cols-3 overflow-hidden rounded-[var(--radius-lg)] border border-line bg-surface">
                    {shops.slice(0, 6).map((s) => (
                      <ShopRow key={s.id} shop={s} following={isFollowing({ id: s.id, following: true })} onToggle={() => void toggle({ id: s.id, name: s.name, following: true })} />
                    ))}
                  </div>
                </section>
              )}
            </>
          ) : tab === "shops" ? (
            shopsPanel
          ) : (
            postsPanel
          )}
        </div>
      </div>
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { appScroller, pageScrollTop, scrollPageTo } from "@/lib/appScroll";
import { updateKept, useKept } from "@/lib/pageMemory";
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Icons } from "@/components/icons";
import {
  Banner,
  Button,
  Dialog,
  EmptyState,
  FeedList,
  FeedPost,
  FeedPostSkeleton,
  IconButton,
  Menu,
  SegmentedControl,
  showToast,
  type FeedPostData,
  type MenuAction,
  type PostKind,
} from "@/components/pk";
import ImageViewerModal from "@/components/ImageViewerModal";
import EditPostDialog from "@/components/post/EditPostDialog";
import type { Photo } from "@/lib/photoShape";
import { useAuthStore } from "@/store/authStore";
import { useAddToCart } from "@/components/product/useAddToCart";
import { productHref } from "@/lib/productLink";
import { useSignInPrompt } from "@/store/signInPromptStore";

export type FeedFilter = "for_you" | "following" | "promos" | "nearby";

/** One post as /api/feed/v2?view=home returns it. */
export interface ApiPost {
  id: string;
  content: string;
  images: string[];
  /** The same photos with their sizes, for the ones that have been measured. */
  photos?: Photo[];
  authorId: string;
  author: { id: string; name: string; avatar?: string | null; role: string; shopId: string | null; isShopVerified: boolean };
  likes: number;
  likedBy: string[];
  commentsCount: number;
  kind: PostKind;
  marketName: string | null;
  saved: boolean;
  product?: {
    id?: string;
    name: string;
    price: number;
    originalPrice?: number;
    /** A running promotion's end. */
    endsAt?: string | null;
    /** When the promotion this post announced ended. */
    promoEndedAt?: string | null;
    image?: string;
    shopId?: string;
    stock?: number;
    isService?: boolean;
    bookable?: boolean;
    isAvailable?: boolean;
    slug?: string | null;
    hasOptions?: boolean;
  } | null;
  createdAt: string;
  /** Only on the reader's own shop posts: people who saw it and orders since. */
  reach?: { seenBy: number; orders: number | null };
}

export interface PostState extends ApiPost {
  liked: boolean;
}

const PAGE_SIZE = 10;
const WEEK = 7 * 86_400_000;
/** The most the feed API gives in one answer. */
const MAX_LIMIT = 60;

/** What one feed is showing: every page loaded so far. */
interface Feed {
  posts: PostState[];
  page: number;
  hasMore: boolean;
  needsLocation: boolean;
}
const BAR_HEIGHT = 56;
const EMPTY_FEED: Feed = { posts: [], page: 1, hasMore: true, needsLocation: false };

const FILTERS: { value: FeedFilter; label: string; signedIn?: boolean }[] = [
  { value: "for_you", label: "For you" },
  // Following needs an account: there is nobody to follow signed out.
  { value: "following", label: "Following", signedIn: true },
  { value: "promos", label: "Promos" },
  { value: "nearby", label: "Nearby" },
];

export function toCard(p: PostState, profileBase: string | null, viewerId?: string | null): FeedPostData {
  const product = p.product && p.product.name ? p.product : null;
  return {
    id: p.id,
    kind: p.kind,
    author: {
      name: p.author.name,
      avatar: p.author.avatar,
      isShop: p.author.role === "shop_owner",
      verified: p.author.isShopVerified,
      // Shops have a public storefront; people's profiles need an account for now.
      href: p.author.shopId ? `/s/${p.author.shopId}` : profileBase ? `${profileBase}/${p.author.id}` : undefined,
      you: Boolean(viewerId && p.authorId === viewerId),
    },
    reach: p.reach ?? null,
    marketName: p.marketName,
    createdAt: p.createdAt,
    text: p.content,
    // `images` is the truth (an edit changes it at once); `photos` adds the sizes.
    photos: p.images.map((url) => p.photos?.find((photo) => photo.url === url) ?? { url }),
    product: product
      ? {
          name: product.name,
          price: product.price,
          wasPrice: product.originalPrice && product.originalPrice > product.price ? product.originalPrice : null,
          // Posts without a live product (old snapshots) don't claim a stock count.
          stock: product.isAvailable === false ? 0 : (product.stock ?? 0),
          isService: product.isService || product.stock === undefined,
          bookable: product.bookable,
          photo: product.image,
          endsAt: product.endsAt ?? null,
          promoEndedAt: product.promoEndedAt ?? null,
          // Live products have their own page; old snapshots only the post.
          href: product.id ? productHref({ id: product.id, slug: product.slug }) : `/post/${p.id}`,
        }
      : null,
    likes: p.likes,
    comments: p.commentsCount,
    href: `/post/${p.id}`,
  };
}

interface HomeFeedProps {
  signedIn: boolean;
  /** Where author names link to; null while logged-out profiles don't exist. */
  profileBase: string | null;
  /** Markets page for "Choose your market" (Nearby with no market yet). */
  marketsHref: string | null;
  /** Bumped by the page after a new post, to load the feed again. */
  refreshKey?: number;
  /**
   * One market's or one shop's posts, newest first, without the For you /
   * Promos / Nearby filters (the market page and the storefront).
   */
  scope?: { locationId?: string; authorId?: string; emptyTitle: string; emptyText: string };
  /** Shown after the second post (Home: deals, or a sign-in prompt). */
  afterSecond?: ReactNode;
  /** Shown when every post has loaded, in place of the plain "all caught up". */
  end?: ReactNode;
}

/**
 * The home feed: For you, Promos and Nearby, loading 10 posts at a time as
 * the reader scrolls. Logged-out taps on Add, Like, Save and Comment open the
 * sign-in sheet and then finish what was tapped.
 */
// Looking-for posts already reported as seen during this visit.
const seenPosts = new Set<string>();

export function HomeFeed({ signedIn, profileBase, marketsHref, refreshKey = 0, scope, afterSecond, end }: HomeFeedProps) {
  const filters = FILTERS.filter((f) => signedIn || !f.signedIn);
  const router = useRouter();
  const userId = useAuthStore((s) => s.user?.id);
  const askToSignIn = useSignInPrompt((s) => s.open);

  const [filter, setFilter] = useKept<FeedFilter>(scope ? "feed-filter:scoped" : "feed-filter", "for_you");
  // Plain values, so a new scope object each render doesn't reload the feed.
  const scoped = Boolean(scope);
  const scopeLocation = scope?.locationId;
  const scopeAuthor = scope?.authorId;
  // Kept between visits, one per filter, so coming back shows the same posts at once.
  const [feed, setFeed, known] = useKept<Feed>(`feed:${userId ?? ""}:${scopeLocation ?? ""}:${scopeAuthor ?? ""}:${filter}`, EMPTY_FEED);
  const { posts, page, hasMore, needsLocation } = feed;
  const setPosts = useCallback((change: (list: PostState[]) => PostState[]) => setFeed((f) => (f === EMPTY_FEED ? f : { ...f, posts: change(f.posts) })), [setFeed]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const loading = busy || (!known && !error);
  const top = useRef<HTMLDivElement>(null);
  const [viewer, setViewer] = useState<{ post: PostState; index: number } | null>(null);
  const [editingPost, setEditingPost] = useState<PostState | null>(null);
  const [hasNewPosts, setHasNewPosts] = useState(false);
  const lastLoadAt = useRef(Date.now());
  const sentinel = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Looking-for cards someone actually scrolled to count toward "Seen by" on
  // the buyer's page. Once per post per visit; the server keeps one per person.
  useEffect(() => {
    const root = listRef.current;
    if (!signedIn || !userId || !root || typeof IntersectionObserver === "undefined") return;
    const ids = new Map<Element, string>();
    root.querySelectorAll("article").forEach((node, i) => {
      const p = posts[i];
      if (p && p.kind === "looking_for" && p.authorId !== userId && !seenPosts.has(p.id)) ids.set(node, p.id);
    });
    if (ids.size === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = ids.get(entry.target);
          if (!entry.isIntersecting || !id || seenPosts.has(id)) continue;
          seenPosts.add(id);
          observer.unobserve(entry.target);
          void fetch("/api/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "feed_view", targetId: id }) }).catch(() => {});
        }
      },
      { root: appScroller(), threshold: 0.5 },
    );
    ids.forEach((_, node) => observer.observe(node));
    return () => observer.disconnect();
  }, [posts, signedIn, userId]);
  // Answers that arrive after the filter changed belong to the old filter.
  const requestId = useRef(0);

  // "quiet" checks what is already on screen without showing that it is loading.
  const load = useCallback(
    async (nextPage: number, how: "replace" | "more" | "quiet", loadedPages = 1) => {
      const id = ++requestId.current;
      if (how !== "quiet") setBusy(true);
      setError(false);
      try {
        const limit = how === "quiet" ? Math.min(MAX_LIMIT, loadedPages * PAGE_SIZE) : PAGE_SIZE;
        const query = new URLSearchParams({ view: "home", page: String(nextPage), limit: String(limit) });
        if (scoped) {
          query.set("sort", "new");
          if (scopeLocation) query.set("locationId", scopeLocation);
          if (scopeAuthor) query.set("authorId", scopeAuthor);
        } else if (filter !== "for_you") query.set("filter", filter);
        const res = await fetch(`/api/feed/v2?${query}`);
        if (!res.ok) throw new Error("feed");
        const data = (await res.json()) as { posts: ApiPost[]; totalPages: number; needsLocation?: boolean };
        if (id !== requestId.current) return;
        // Don't open with the same posts again right after a login or a refresh.
        const recentKey = `recentSeen:${userId ?? "anon"}`;
        const recentSeen: string[] = (() => { try { return JSON.parse(localStorage.getItem(recentKey) || "[]"); } catch { return []; } })();
        let ordered = data.posts;
        // Posts this reader hasn't seen go first, but only this week's: an old post
        // never jumps ahead for being unseen. Seen ones move down and stay in the
        // feed. One shop's or market's posts keep their order, newest first.
        if (how === "replace" && nextPage === 1 && !scoped) {
          const first = (p: ApiPost) => !recentSeen.includes(p.id) && Date.now() - new Date(p.createdAt).getTime() < WEEK;
          ordered = [...data.posts.filter(first), ...data.posts.filter((p) => !first(p))];
        }
        const fresh = ordered.map((p) => ({ ...p, liked: Boolean(userId && p.likedBy.includes(userId)) }));
        // Remember what was shown so the next visit skips the repeats.
        try {
          const cur = JSON.parse(localStorage.getItem(recentKey) || "[]");
          const next = [...new Set([...fresh.map((p) => p.id), ...cur])].slice(0, 20);
          localStorage.setItem(recentKey, JSON.stringify(next));
        } catch {}
        // Someone who has scrolled down keeps their place: their posts get today's
        // likes, prices and stock, and new posts wait until they are at the top.
        const keepPlace = how === "quiet" && pageScrollTop() >= 200;
        setFeed((f) => {
          const needsLocation = Boolean(data.needsLocation);
          if (keepPlace && f.posts.length > 0) {
            const now = new Map(fresh.map((p) => [p.id, p]));
            return { ...f, posts: f.posts.map((p) => now.get(p.id) ?? p), needsLocation };
          }
          if (how === "more") {
            const seen = new Set(f.posts.map((p) => p.id));
            return { posts: [...f.posts, ...fresh.filter((p) => !seen.has(p.id))], page: nextPage, hasMore: nextPage < data.totalPages, needsLocation };
          }
          return { posts: fresh, page: Math.ceil(limit / PAGE_SIZE), hasMore: data.totalPages > 1, needsLocation };
        });
      lastLoadAt.current = Date.now();
      } catch {
        // A quiet check that fails leaves the feed as it was.
        if (id === requestId.current && how !== "quiet") setError(true);
      } finally {
        if (id === requestId.current) setBusy(false);
      }
    },
    [filter, userId, scoped, scopeLocation, scopeAuthor, setFeed]
  );

  // A feed seen before is on screen already and only gets checked. A new one, or
  // one that just got a new post, loads from the first page.
  const atStart = useRef({ known, page });
  useEffect(() => {
    atStart.current = { known, page };
  });
  const loadedFor = useRef(refreshKey);
  useEffect(() => {
    const posted = loadedFor.current !== refreshKey;
    loadedFor.current = refreshKey;
    const stale = atStart.current.known && Date.now() - lastLoadAt.current > 5 * 60 * 1000;
    if (atStart.current.known && !posted && !stale) void load(1, "quiet", atStart.current.page);
    else void load(1, "replace");
  }, [load, refreshKey]);

  // Live changes from other people. Every like and comment sends this event too,
  // so only new, edited and deleted posts count, and the list reloads only for
  // someone still at the top: never under a reader who has scrolled down.
  useEffect(() => {
    const onFeedUpdated = (event: Event) => {
      const { type, postId } = (event as CustomEvent<{ type?: string; postId?: string } | undefined>).detail ?? {};
      if (type === "post_deleted") setPosts((list) => list.filter((p) => p.id !== postId));
      else if ((type === "post_created" || type === "post_updated") && pageScrollTop() < 200) { setHasNewPosts(false); void load(1, "quiet"); }
      else if (type === "post_created" || type === "post_updated") setHasNewPosts(true);
    };
    window.addEventListener("feed-updated", onFeedUpdated);
    return () => window.removeEventListener("feed-updated", onFeedUpdated);
  }, [load, setPosts]);

  // Load the next page as the end of the list comes into view.
  useEffect(() => {
    const node = sentinel.current;
    if (!node || !hasMore || loading || error) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void load(page + 1, "more");
      },
      // The margin only counts when the root is the area that scrolls.
      { root: appScroller(), rootMargin: "600px 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [error, hasMore, load, loading, page]);

  const patch = (id: string, change: Partial<PostState>) => setPosts((list) => list.map((p) => (p.id === id ? { ...p, ...change } : p)));

  // Another filter starts at its first post, just under the top bar.
  const changeFilter = (next: FeedFilter) => {
    setFilter(next);
    const above = top.current?.getBoundingClientRect().top ?? 0;
    if (above < BAR_HEIGHT) scrollPageTo(Math.max(0, pageScrollTop() + above - BAR_HEIGHT));
  };

  const comment = (p: PostState) => {
    if (!signedIn) {
      askToSignIn({
        title: p.kind === "looking_for" ? "Sign in to reply" : "Sign in to comment",
        description: "You'll come straight back to this post.",
        onSignedIn: () => `/post/${p.id}`,
      });
      return;
    }
    router.push(`/post/${p.id}`);
  };

  const { like, save, share, add, canAdd, menuFor, deleteDialog } = usePostActions({
    signedIn,
    patch,
    onDeleted: (id) => setPosts((list) => list.filter((item) => item.id !== id)),
    onEdit: (p) => setEditingPost(p),
  });

  return (
    <div ref={top} className="flex flex-col gap-3 lg:gap-4">
      {!scope && (
        // Stays under the top bar as the feed scrolls.
        <div className="pk-feed-tabs">
          <SegmentedControl label="Show" value={filter} onChange={changeFilter} options={filters.map((f) => ({ value: f.value, label: f.label }))} />
        </div>
      )}

      {hasNewPosts && (
        <button
          type="button"
          onClick={() => { setHasNewPosts(false); void load(1, "replace"); if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" }); }}
          className="rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white shadow"
        >
          New posts available — tap to load
        </button>
      )}
      {error && posts.length === 0 ? (
        <Banner
          tone="danger"
          title="The feed didn't load"
          actions={
            <Button size="sm" onClick={() => void load(1, "replace")}>
              Try again
            </Button>
          }
        >
          Check your connection, then try again.
        </Banner>
      ) : needsLocation ? (
        <EmptyState
          icon={Icons.marketLocation}
          title="Choose your market"
          action={
            marketsHref ? (
              <Button href={marketsHref} variant="brand">
                See markets
              </Button>
            ) : undefined
          }
        >
          {signedIn ? "Pick the market you shop at, and Nearby shows posts from its shops." : "Sign in and pick your market to see posts from shops near you."}
        </EmptyState>
      ) : !loading && posts.length === 0 && scope ? (
        <EmptyState icon={Icons.home} title={scope.emptyTitle}>
          {scope.emptyText}
        </EmptyState>
      ) : !loading && posts.length === 0 && filter === "following" ? (
        <EmptyState icon={Icons.shop} title="No posts from shops you follow" action={marketsHref ? <Button href={marketsHref} variant="primary">Browse markets</Button> : undefined}>
          Follow shops from their page, and their new stock shows here first.
        </EmptyState>
      ) : !loading && posts.length === 0 ? (
        <EmptyState icon={filter === "promos" ? Icons.promo : Icons.home} title={filter === "promos" ? "No promos running" : "Nothing posted yet"}>
          {filter === "promos" ? "When shops lower their prices, the deals show here." : "When shops post what they have today, it shows here."}
        </EmptyState>
      ) : (
        <div ref={listRef}>
        <FeedList>
          {posts.map((p, i) => [
            <FeedPost
              key={p.id}
              priority={i === 0}
              onPhoto={(index) => setViewer({ post: p, index })}
              // A product post's photo opens the product, like its name; plain posts open the viewer.
              photoHref={p.product?.id ? productHref({ id: p.product.id, slug: p.product.slug }) : undefined}
              className="pk-anim-rise"
              post={toCard(p, profileBase, userId)}
              likesHref={signedIn ? `/post/${p.id}/likes` : undefined}
              liked={p.liked}
              saved={p.saved}
              onLike={() => void like(p)}
              onComment={() => comment(p)}
              onShare={() => void share(p)}
              onSave={() => void save(p)}
              onAdd={canAdd(p) ? () => add(p) : undefined}
              productAction={
                // The owner restocks their own sold-out product right from the post.
                p.reach && p.product?.id && !p.product.isService && (p.product.isAvailable === false || (p.product.stock ?? 0) <= 0) ? (
                  <Button href={`/shop/products/${p.product.id}`}>Restock</Button>
                ) : undefined
              }
              menu={menuFor(p)}
            />,
            i === 1 && afterSecond ? <Fragment key="after-second">{afterSecond}</Fragment> : null,
          ])}
        </FeedList>
        </div>
      )}

      {loading && (
        <div className="flex flex-col gap-3 lg:gap-4" aria-busy="true" aria-label="Loading posts">
          <FeedPostSkeleton />
          {posts.length === 0 && <FeedPostSkeleton />}
        </div>
      )}
      {error && posts.length > 0 && (
        <div className="flex justify-center py-4">
          <Button onClick={() => void load(page + 1, "more")}>Load more posts</Button>
        </div>
      )}
      {!hasMore && posts.length > 0 && (end ?? <p className="m-0 py-6 text-center text-caption text-ink-muted">You&rsquo;re all caught up</p>)}
      <div ref={sentinel} aria-hidden />

      {deleteDialog}
      <EditPostDialog
        open={Boolean(editingPost)}
        onOpenChange={(o) => !o && setEditingPost(null)}
        post={editingPost ? { ...editingPost, price: editingPost.product?.id ? editingPost.product.price : undefined, normalPrice: editingPost.product?.originalPrice } : { id: "", content: "", images: [] }}
        onSaved={(updated) => {
          setPosts((list) => list.map((p) => (p.id === editingPost?.id ? { ...p, content: updated.content, images: updated.images } : p)));
          setEditingPost(null);
        }}
      />
      <ImageViewerModal isOpen={Boolean(viewer)} onClose={() => setViewer(null)} images={viewer?.post.images ?? []} initialIndex={viewer?.index ?? 0} alt={viewer?.post.product?.name ?? ""} />
    </div>
  );
}

/**
 * What a post's buttons do, the same in the feed and on the post page: Like
 * and Save (guests sign in first, then it happens), Share, Add (the quick view
 * for products with options) and the "…" menu with Delete for the author.
 */
export function usePostActions({
  signedIn,
  patch,
  onDeleted,
  onEdit,
}: {
  /** Anyone signed in can like and save; only customers buy. */
  signedIn: boolean;
  patch: (id: string, change: Partial<PostState>) => void;
  onDeleted: (id: string) => void;
  onEdit?: (p: PostState) => void;
}) {
  const userId = useAuthStore((s) => s.user?.id);
  const role = useAuthStore((s) => s.user?.role);
  const askToSignIn = useSignInPrompt((s) => s.open);
  const { addOrChoose, canBuy } = useAddToCart();
  const [deleting, setDeleting] = useState<PostState | null>(null);

  const like = async (p: PostState) => {
    if (!signedIn) {
      askToSignIn({
        title: "Sign in to like posts",
        description: "You'll come straight back to the feed.",
        onSignedIn: async () => {
          await sendLike(p.id);
        },
      });
      return;
    }
    // Show it at once; put it back if the server says no.
    patch(p.id, { liked: !p.liked, likes: p.likes + (p.liked ? -1 : 1) });
    try {
      const result = await sendLike(p.id);
      patch(p.id, { liked: result.liked, likes: result.likesCount });
    } catch {
      patch(p.id, { liked: p.liked, likes: p.likes });
      showToast("Couldn't like the post. Try again.");
    }
  };

  const save = async (p: PostState) => {
    if (!signedIn) {
      askToSignIn({
        title: "Sign in to save posts",
        description: "Saved posts wait for you on the Saved page.",
        onSignedIn: async () => {
          await fetch(`/api/feed/${p.id}/save`, { method: "POST" });
        },
      });
      return;
    }
    patch(p.id, { saved: !p.saved });
    try {
      const res = await fetch(`/api/feed/${p.id}/save`, { method: p.saved ? "DELETE" : "POST" });
      if (!res.ok) throw new Error("save");
      showToast(p.saved ? "Removed from Saved" : "Saved");
    } catch {
      patch(p.id, { saved: p.saved });
      showToast("Couldn't save the post. Try again.");
    }
  };

  const share = async (p: PostState) => {
    const url = `${window.location.origin}/post/${p.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: p.author.name, text: p.content.slice(0, 120), url });
        return;
      }
      await navigator.clipboard.writeText(url);
      showToast("Link copied");
    } catch {
      // Closing the share sheet throws too; nothing to tell the person.
    }
  };

  const add = (p: PostState) => {
    const product = p.product;
    if (!product?.id || !product.shopId) return;
    addOrChoose({
      id: product.id,
      slug: product.slug,
      name: product.name,
      price: product.price,
      wasPrice: product.originalPrice,
      photo: product.image,
      stock: product.isService ? 1 : (product.stock ?? 0),
      isService: product.isService,
      bookable: product.bookable,
      shopId: product.shopId,
      shopName: p.author.name,
      hasOptions: product.hasOptions,
    });
  };

  const confirmDelete = async () => {
    const p = deleting;
    if (!p) return;
    setDeleting(null);
    try {
      const res = await fetch(`/api/feed/${p.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("delete");
      // It goes from every feed remembered from earlier too, not only the one on screen.
      updateKept<Feed>("feed:", (f) => ({ ...f, posts: f.posts.filter((x) => x.id !== p.id) }));
      onDeleted(p.id);
      showToast("Post deleted");
    } catch {
      showToast("Couldn't delete the post. Try again.");
    }
  };

  const stopPromotion = async (p: PostState) => {
    try {
      const res = await fetch("/api/feed", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: p.id, action: "end_promotion" }),
      });
      if (!res.ok) throw new Error("stop");
      const original = p.product?.originalPrice ?? p.product?.price ?? 0;
      patch(p.id, {
        kind: "post",
        product: p.product ? { ...p.product, price: original, originalPrice: undefined, endsAt: null } : p.product,
      });
      showToast("Promotion ended");
    } catch {
      showToast("Couldn't stop the promotion. Try again.");
    }
  };

  const menuFor = (p: PostState, extra: MenuAction[] = []) => {
    const items: MenuAction[] = [{ label: "Share", icon: Icons.share, onSelect: () => void share(p) }, ...extra];
    if (userId && (p.authorId === userId || role === "admin")) {
      if (p.kind === "promo") {
        items.push({ label: "Stop promotion", icon: Icons.promo, onSelect: () => void stopPromotion(p) });
      }
      items.push({ label: "Edit post", icon: Icons.edit, onSelect: () => onEdit?.(p) });
      items.push({ label: "Delete post", icon: Icons.delete, danger: true, onSelect: () => setDeleting(p) });
    }
    return <Menu trigger={<IconButton icon={Icons.more} label="Post options" />} items={items} />;
  };

  const canAdd = (p: PostState) =>
    canBuy &&
    Boolean(p.product?.id && p.product.shopId && p.product.isAvailable !== false && (p.product.isService || (p.product.stock ?? 0) > 0));

  const deleteDialog = (
    <Dialog
      open={Boolean(deleting)}
      onOpenChange={(open) => !open && setDeleting(null)}
      title="Delete this post?"
      description="It disappears from the feed for everyone. You can't undo this."
      actions={
        <>
          <Button onClick={() => setDeleting(null)}>Keep post</Button>
          <Button variant="danger" onClick={() => void confirmDelete()}>
            Delete post
          </Button>
        </>
      }
    />
  );

  return { like, save, share, add, canAdd, menuFor, deleteDialog };
}

async function sendLike(postId: string): Promise<{ liked: boolean; likesCount: number }> {
  const res = await fetch("/api/feed", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: postId, action: "like" }),
  });
  if (!res.ok) throw new Error("like");
  return res.json();
}

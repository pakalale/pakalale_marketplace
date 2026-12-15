"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icons } from "@/components/icons";
import {
  Banner,
  Button,
  Chip,
  ChipRow,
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
import { useAuthStore } from "@/store/authStore";
import { useCartStore } from "@/store/cartStore";
import { useSignInPrompt } from "@/store/signInPromptStore";

export type FeedFilter = "for_you" | "promos" | "nearby";

/** One post as /api/feed/v2?view=home returns it. */
interface ApiPost {
  id: string;
  content: string;
  images: string[];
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
    image?: string;
    shopId?: string;
    stock?: number;
    isService?: boolean;
    isAvailable?: boolean;
  } | null;
  createdAt: string;
}

interface PostState extends ApiPost {
  liked: boolean;
}

const PAGE_SIZE = 10;

const FILTERS: { value: FeedFilter; label: string; icon?: typeof Icons.promo }[] = [
  { value: "for_you", label: "For you" },
  { value: "promos", label: "Promos", icon: Icons.promo },
  { value: "nearby", label: "Nearby", icon: Icons.marketLocation },
];

function toCard(p: PostState, profileBase: string | null): FeedPostData {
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
    },
    marketName: p.marketName,
    createdAt: p.createdAt,
    text: p.content,
    photos: p.images,
    product: product
      ? {
          name: product.name,
          price: product.price,
          wasPrice: product.originalPrice && product.originalPrice > product.price ? product.originalPrice : null,
          // Posts without a live product (old snapshots) don't claim a stock count.
          stock: product.isAvailable === false ? 0 : (product.stock ?? 0),
          isService: product.isService || product.stock === undefined,
          photo: product.image,
          href: `/post/${p.id}`,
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
}

/**
 * The home feed: For you, Promos and Nearby, loading 10 posts at a time as
 * the reader scrolls. Logged-out taps on Add, Like, Save and Comment open the
 * sign-in sheet and then finish what was tapped.
 */
export function HomeFeed({ signedIn, profileBase, marketsHref, refreshKey = 0, scope }: HomeFeedProps) {
  const router = useRouter();
  const userId = useAuthStore((s) => s.user?.id);
  const addItem = useCartStore((s) => s.addItem);
  const askToSignIn = useSignInPrompt((s) => s.open);

  const [filter, setFilter] = useState<FeedFilter>("for_you");
  // Plain values, so a new scope object each render doesn't reload the feed.
  const scoped = Boolean(scope);
  const scopeLocation = scope?.locationId;
  const scopeAuthor = scope?.authorId;
  const [posts, setPosts] = useState<PostState[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [needsLocation, setNeedsLocation] = useState(false);
  const [deleting, setDeleting] = useState<PostState | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  // Answers that arrive after the filter changed belong to the old filter.
  const requestId = useRef(0);

  const load = useCallback(
    async (nextPage: number, replace: boolean) => {
      const id = ++requestId.current;
      setLoading(true);
      setError(false);
      try {
        const query = new URLSearchParams({ view: "home", page: String(nextPage), limit: String(PAGE_SIZE) });
        if (scoped) {
          query.set("sort", "new");
          if (scopeLocation) query.set("locationId", scopeLocation);
          if (scopeAuthor) query.set("authorId", scopeAuthor);
        } else if (filter !== "for_you") query.set("filter", filter);
        const res = await fetch(`/api/feed/v2?${query}`);
        if (!res.ok) throw new Error("feed");
        const data = (await res.json()) as { posts: ApiPost[]; totalPages: number; needsLocation?: boolean };
        if (id !== requestId.current) return;
        const fresh = data.posts.map((p) => ({ ...p, liked: Boolean(userId && p.likedBy.includes(userId)) }));
        setPosts((current) => {
          if (replace) return fresh;
          const seen = new Set(current.map((p) => p.id));
          return [...current, ...fresh.filter((p) => !seen.has(p.id))];
        });
        setPage(nextPage);
        setHasMore(nextPage < data.totalPages);
        setNeedsLocation(Boolean(data.needsLocation));
      } catch {
        if (id === requestId.current) setError(true);
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [filter, userId, scoped, scopeLocation, scopeAuthor]
  );

  useEffect(() => {
    // A new filter (or a new post) starts the list again from the top.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading state for the fetch that follows
    setPosts([]);
    setHasMore(true);
    void load(1, true);
  }, [load, refreshKey]);

  // Load the next page as the end of the list comes into view.
  useEffect(() => {
    const node = sentinel.current;
    if (!node || !hasMore || loading || error) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void load(page + 1, false);
      },
      { rootMargin: "600px 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [error, hasMore, load, loading, page]);

  const patch = (id: string, change: Partial<PostState>) => setPosts((list) => list.map((p) => (p.id === id ? { ...p, ...change } : p)));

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
    const line = {
      productId: product.id,
      name: product.name,
      image: product.image,
      price: product.price,
      originalPrice: product.originalPrice,
      stock: product.isService ? 1 : (product.stock ?? 0),
      shopId: product.shopId,
      shopName: p.author.name,
    };
    if (!signedIn) {
      askToSignIn({
        title: "Sign in to add to cart",
        description: `You'll come straight back to the ${product.name.toLowerCase()}.`,
        onSignedIn: () => {
          addItem(line);
          showToast(`Added ${product.name} to your cart`);
        },
      });
      return;
    }
    addItem(line);
    showToast("Added to cart", { action: { label: "View cart", onClick: () => router.push("/customer/cart") } });
  };

  const confirmDelete = async () => {
    const p = deleting;
    if (!p) return;
    setDeleting(null);
    try {
      const res = await fetch(`/api/feed/${p.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("delete");
      setPosts((list) => list.filter((item) => item.id !== p.id));
      showToast("Post deleted");
    } catch {
      showToast("Couldn't delete the post. Try again.");
    }
  };

  const menuFor = (p: PostState) => {
    const items: MenuAction[] = [{ label: "Share", icon: Icons.share, onSelect: () => void share(p) }];
    if (userId && p.authorId === userId) {
      items.push({ label: "Delete post", icon: Icons.delete, danger: true, onSelect: () => setDeleting(p) });
    }
    return <Menu trigger={<IconButton icon={Icons.more} label="Post options" />} items={items} />;
  };

  const canAdd = (p: PostState) =>
    Boolean(p.product?.id && p.product.shopId && p.product.isAvailable !== false && (p.product.isService || (p.product.stock ?? 0) > 0));

  return (
    <div className="flex flex-col gap-3 lg:gap-4">
      {!scope && (
        <ChipRow label="Show" className="px-4 lg:hidden">
          {FILTERS.map((f) => (
            <Chip key={f.value} selected={filter === f.value} onClick={() => setFilter(f.value)}>
              {f.label}
            </Chip>
          ))}
        </ChipRow>
      )}
      {!scope && (
        <SegmentedControl
          label="Show"
          className="hidden lg:flex"
          value={filter}
          onChange={setFilter}
          options={FILTERS.map((f) => ({
            value: f.value,
            label: (
              <span className="inline-flex items-center gap-1.5">
                {f.icon && <f.icon className="pk-ico-sm" aria-hidden />}
                {f.label}
              </span>
            ),
          }))}
        />
      )}

      {error && posts.length === 0 ? (
        <Banner
          tone="danger"
          title="The feed didn't load"
          actions={
            <Button size="sm" onClick={() => void load(1, true)}>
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
      ) : !loading && posts.length === 0 ? (
        <EmptyState icon={filter === "promos" ? Icons.promo : Icons.home} title={filter === "promos" ? "No promos running" : "Nothing posted yet"}>
          {filter === "promos" ? "When shops lower their prices, the deals show here." : "When shops post what they have today, it shows here."}
        </EmptyState>
      ) : (
        <FeedList>
          {posts.map((p) => (
            <FeedPost
              key={p.id}
              className="pk-anim-rise"
              post={toCard(p, profileBase)}
              liked={p.liked}
              saved={p.saved}
              onLike={() => void like(p)}
              onComment={() => comment(p)}
              onShare={() => void share(p)}
              onSave={() => void save(p)}
              onAdd={canAdd(p) ? () => add(p) : undefined}
              menu={menuFor(p)}
            />
          ))}
        </FeedList>
      )}

      {loading && (
        <div className="flex flex-col gap-3 lg:gap-4" aria-busy="true" aria-label="Loading posts">
          <FeedPostSkeleton />
          {posts.length === 0 && <FeedPostSkeleton />}
        </div>
      )}
      {error && posts.length > 0 && (
        <div className="flex justify-center py-4">
          <Button onClick={() => void load(page + 1, false)}>Load more posts</Button>
        </div>
      )}
      {!hasMore && posts.length > 0 && <p className="m-0 py-6 text-center text-caption text-ink-muted">You&rsquo;re all caught up</p>}
      <div ref={sentinel} aria-hidden />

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
    </div>
  );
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

"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";

// ── Client-side cache with stale-while-revalidate ──
const clientCache = new Map<string, { data: unknown; timestamp: number }>();
const STALE_TIME = 60_000; // Data is considered fresh for 60 seconds
const CACHE_MAX = 200; // Max cached entries

function getCachedData<T>(key: string): T | null {
  const entry = clientCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > STALE_TIME * 5) {
    // Expired after 5x stale time
    clientCache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCachedData(key: string, data: unknown): void {
  // Evict oldest if at max
  if (clientCache.size >= CACHE_MAX) {
    const oldest = clientCache.keys().next().value;
    if (oldest) clientCache.delete(oldest);
  }
  clientCache.set(key, { data, timestamp: Date.now() });
}

/** Drop cached responses whose URL starts with `prefix` (client-side only). */
export function invalidateClientCache(prefix?: string): void {
  for (const key of clientCache.keys()) {
    if (!prefix || key.startsWith(prefix)) clientCache.delete(key);
  }
}

function isStale(key: string): boolean {
  const entry = clientCache.get(key);
  if (!entry) return true;
  return Date.now() - entry.timestamp > STALE_TIME;
}

// Deduplicate in-flight requests across all component instances
const inflight = new Map<string, Promise<unknown>>();
const inflightResolvers = new Map<string, { resolve: (v: unknown) => void; reject: (e: unknown) => void }[]>();

async function fetchWithDedupe<T>(url: string): Promise<T> {
  // If already in-flight, wait for the same request
  const existing = inflight.get(url);
  if (existing) return existing as Promise<T>;

  const promise = fetch(url).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  });

  inflight.set(url, promise);

  try {
    const result = await promise;
    return result as T;
  } finally {
    inflight.delete(url);
  }
}

// ── Generic fetch hook with SWR ──
function useFetch<T>(url: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(() => {
    if (!url) return null;
    return getCachedData<T>(url);
  });
  const [loading, setLoading] = useState(() => {
    if (!url) return false;
    return !getCachedData<T>(url); // Only show loading if no cache
  });
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const urlRef = useRef(url);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Track URL changes
  useEffect(() => {
    urlRef.current = url;
  }, [url]);

  const fetchData = useCallback(
    async (forceRefresh = false) => {
      if (!url) {
        setLoading(false);
        return;
      }

      // Check cache first
      const cached = getCachedData<T>(url);

      if (cached && !forceRefresh) {
        setData(cached);
        setLoading(false);

        // Only refetch if data is stale
        if (!isStale(url)) return;
      } else if (!cached) {
        setLoading(true);
      }

      try {
        setError(null);
        const json = await fetchWithDedupe<T>(url);

        if (!mountedRef.current || urlRef.current !== url) return;
        setData(json);
        setCachedData(url, json);
      } catch (e) {
        if (!mountedRef.current || urlRef.current !== url) return;
        setError(e instanceof Error ? e.message : "Unknown error");
      } finally {
        if (mountedRef.current) setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [url, ...deps]
  );

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const refetch = useCallback(() => fetchData(true), [fetchData]);

  // Optimistic update — update cache + state instantly
  const setDataOptimistic = useCallback(
    (updater: T | ((prev: T | null) => T)) => {
      setData((prev) => {
        const next = typeof updater === "function" ? (updater as (prev: T | null) => T)(prev) : updater;
        if (url) setCachedData(url, next);
        return next;
      });
    },
    [url]
  );

  return { data, loading, error, refetch, setData: setDataOptimistic };
}

// ── Products ──
export function useProducts(params?: {
  shopId?: string;
  search?: string;
  category?: string | string[];
  available?: boolean;
  hasImage?: boolean;
  hasMedia?: boolean;
  onSale?: boolean;
  locationId?: string;
  sort?: string;
  order?: "asc" | "desc";
  page?: number;
  limit?: number;
}) {
  const searchParams = new URLSearchParams();
  if (params?.shopId) searchParams.set("shopId", params.shopId);
  if (params?.search) searchParams.set("search", params.search);
  [params?.category ?? []].flat().forEach((category) => {
    if (category && category !== "all") searchParams.append("category", category);
  });
  if (params?.available) searchParams.set("available", "true");
  if (params?.hasImage) searchParams.set("hasImage", "true");
  if (params?.hasMedia) searchParams.set("hasMedia", "true");
  if (params?.onSale) searchParams.set("onSale", "true");
  if (params?.locationId && params.locationId !== "all") searchParams.set("locationId", params.locationId);
  if (params?.sort) searchParams.set("sort", params.sort);
  if (params?.order) searchParams.set("order", params.order);
  if (params?.page) searchParams.set("page", String(params.page));
  if (params?.limit) searchParams.set("limit", String(params.limit));

  const qs = searchParams.toString();
  const url = `/api/products${qs ? `?${qs}` : ""}`;

  return useFetch<{
    products: ProductData[];
    total: number;
    page?: number;
    totalPages: number;
    categories?: string[];
  }>(url, [
    params?.shopId,
    params?.search,
    params?.available,
    params?.hasImage,
    params?.hasMedia,
    params?.onSale,
    params?.locationId,
    params?.sort,
    params?.order,
    params?.page,
    params?.limit,
  ]);
}

export interface ProductData {
  id: string;
  name: string;
  description: string;
  price: number;
  /** What the shop paid for the item. Private: used for profit, never shown as a discount. */
  costPrice?: number;
  originalPrice?: number;
  discount?: number;
  images: string[];
  category: string;
  stock: number;
  isAvailable: boolean;
  /** True when the product's shop is not trading (suspended). */
  unavailable?: boolean;
  shopId: string | { id: string; name: string; locationId?: string; rating?: number };
  views: number;
  rating: number;
  reviews: number;
  tags?: string[];
  createdAt: string;
  updatedAt: string;
}

export async function updateProduct(id: string, data: Record<string, unknown>) {
  const res = await fetch("/api/products", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, ...data }),
  });
  return res.json();
}

export async function deleteProduct(id: string) {
  const res = await fetch(`/api/products?id=${id}`, { method: "DELETE" });
  return res.json();
}

export async function createProduct(data: Record<string, unknown>) {
  const res = await fetch("/api/products", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  return res.json();
}

// ── Shops ──
export function useShops(params?: { locationId?: string; ownerId?: string; search?: string; trending?: boolean }) {
  const searchParams = new URLSearchParams();
  if (params?.locationId) searchParams.set("locationId", params.locationId);
  if (params?.ownerId) searchParams.set("ownerId", params.ownerId);
  if (params?.search) searchParams.set("search", params.search);
  if (params?.trending) searchParams.set("trending", "true");

  const qs = searchParams.toString();
  const url = `/api/shops${qs ? `?${qs}` : ""}`;

  return useFetch<{ shops: ShopData[] }>(url, [params?.locationId, params?.ownerId, params?.search, params?.trending]);
}

export function useShop(id: string | null) {
  const [ownerViewKey] = useState(() => Math.random().toString(36).slice(2));
  const url = id ? `/api/shops?id=${id}&ownerView=${ownerViewKey}` : null;

  const { data, loading, error, refetch } = useFetch<{ shop: ShopData }>(
    url,
    [id, ownerViewKey]
  );

  return { data, loading, error, refetch };
}

export interface ShopVisitorData {
  id: string;
  visitor: { id: string; firstName: string; lastName: string; avatar?: string };
  lastViewedAt: string;
}

export function useShopVisitors(ownerId: string | null) {
  // Use a stable URL so the SWR cache can actually hit; the timestamp-based
  // cache-busting previously called Date.now() on every render, producing a
  // new URL each render and triggering an infinite fetch loop that froze the app.
  const url = ownerId ? "/api/shops/views" : null;

  return useFetch<{ views: ShopVisitorData[] }>(url, [ownerId]);
}

export interface ShopData {
  id: string;
  name: string;
  description: string;
  ownerId: string | { id: string; firstName: string; lastName: string; email: string; avatar?: string };
  locationId?: string;
  physicalAddress?: string | null;
  /** Exact shop pin, used for pickup maps and Google Maps directions. */
  coordinates?: { lat: number; lng: number };
  status: "pending" | "verified" | "rejected";
  contact: { phone: string; email: string; whatsapp?: string };
  hours: Record<string, { open: string; close: string; closed: boolean }>;
  coverImage?: string;
  profileImage?: string;
  images: string[];
  specialties: string[];
  rating?: number;
  totalReviews: number;
  productCount?: number;
  totalViews?: number;
  orderCount?: number;
  trendingScore?: number;
  /** A few in-stock products used for preview thumbnails around the platform. */
  previewProducts?: ProductData[];
  createdAt: string;
  updatedAt: string;
  /** Verification fields returned by /api/admin/shops and /api/shops when populated. */
  verificationDocuments?: {
    businessLicense?: string;
    taxCertificate?: string;
    nationalId?: string;
    other?: string[];
  };
  verificationNotes?: string;
  rejectedReason?: string;
  verifiedAt?: string;
}

export async function updateShop(id: string, data: Record<string, unknown>) {
  const res = await fetch("/api/shops", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, ...data }),
  });
  const result = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(result?.error || "Could not update the shop");
  invalidateClientCache("/api/shops");
  return result;
}

// ── Orders ──
export function useOrders(params?: { shopId?: string; customerId?: string; status?: string }) {
  const searchParams = new URLSearchParams();
  if (params?.shopId) searchParams.set("shopId", params.shopId);
  if (params?.customerId) searchParams.set("customerId", params.customerId);
  if (params?.status && params.status !== "all") searchParams.set("status", params.status);

  const qs = searchParams.toString();
  const url = `/api/orders${qs ? `?${qs}` : ""}`;

  return useFetch<{ orders: OrderData[] }>(url, [params?.shopId, params?.customerId, params?.status]);
}

export interface OrderData {
  id: string;
  customerId: string | { id: string; firstName: string; lastName: string };
  shopId: string | { id: string; name: string };
  items: Array<{
    productId: string | { id: string; name: string; images: string[] };
    quantity: number;
    price: number;
  }>;
  status:
    | "order_placed"
    | "approved"
    | "agent_assigned"
    | "delivery_in_progress"
    | "delivered"
    | "completed"
    | "cancelled";
  total: number;
  paymentMethod?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export async function updateOrder(id: string, data: Record<string, unknown>) {
  const res = await fetch("/api/orders", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, ...data }),
  });
  return res.json();
}

// ── Feed ──
export function useFeed(params?: { filter?: string; locationId?: string; authorId?: string }) {
  const searchParams = new URLSearchParams();
  if (params?.filter && params.filter !== "all") searchParams.set("filter", params.filter);
  if (params?.locationId) searchParams.set("locationId", params.locationId);
  if (params?.authorId) searchParams.set("authorId", params.authorId);

  const qs = searchParams.toString();
  const url = `/api/feed${qs ? `?${qs}` : ""}`;

  return useFetch<{ posts: FeedPostData[]; total: number }>(url, [params?.filter, params?.locationId, params?.authorId]);
}

export function useShopPosts(ownerId: string | null) {
  const url = ownerId
    ? `/api/feed?authorId=${encodeURIComponent(ownerId)}&mode=chronological&limit=50`
    : null;

  return useFetch<{ posts: FeedPostData[]; total: number }>(url, [ownerId]);
}

// ── Infinite Feed (Facebook-style cursor pagination) ──
export function useInfiniteFeed(params?: {
  filter?: string;
  locationId?: string;
  authorId?: string;
  mode?: "ranked" | "chronological";
  /** Viewer id so the feed can show which posts they already liked. */
  userId?: string;
}) {
  const [posts, setPosts] = useState<FeedPostData[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const cursorRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // Build base query params
  const buildUrl = useCallback((cursor?: string | null) => {
    const sp = new URLSearchParams();
    if (params?.filter && params.filter !== "all") sp.set("filter", params.filter);
    if (params?.locationId) sp.set("locationId", params.locationId);
    if (params?.authorId) sp.set("authorId", params.authorId);
    if (params?.userId) sp.set("userId", params.userId);
    sp.set("mode", params?.mode || "ranked");
    sp.set("limit", "20");
    if (cursor) sp.set("cursor", cursor);
    return `/api/feed?${sp.toString()}`;
  }, [params?.filter, params?.locationId, params?.authorId, params?.mode, params?.userId]);

  // Initial load
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setPosts([]);
    cursorRef.current = null;
    setHasMore(true);
    setError(null);

    fetch(buildUrl(null))
      .then((r) => r.json())
      .then((data) => {
        if (cancelled || !mountedRef.current) return;
        setPosts(data.posts || []);
        cursorRef.current = data.cursor;
        setHasMore(data.hasMore);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled || !mountedRef.current) return;
        setError(err.message);
        setLoading(false);
      });

    return () => { cancelled = true; };
  }, [buildUrl]);

  // Load more (called by IntersectionObserver)
  const loadMore = useCallback(() => {
    if (loadingMore || !hasMore || !cursorRef.current) return;
    setLoadingMore(true);

    fetch(buildUrl(cursorRef.current))
      .then((r) => r.json())
      .then((data) => {
        if (!mountedRef.current) return;
        setPosts((prev) => [...prev, ...(data.posts || [])]);
        cursorRef.current = data.cursor;
        setHasMore(data.hasMore);
        setLoadingMore(false);
      })
      .catch((err) => {
        if (!mountedRef.current) return;
        setError(err.message);
        setLoadingMore(false);
      });
  }, [loadingMore, hasMore, buildUrl]);

  // Refresh from top
  const refresh = useCallback(() => {
    setLoading(true);
    cursorRef.current = null;
    setHasMore(true);
    setError(null);

    fetch(buildUrl(null))
      .then((r) => r.json())
      .then((data) => {
        if (!mountedRef.current) return;
        setPosts(data.posts || []);
        cursorRef.current = data.cursor;
        setHasMore(data.hasMore);
        setLoading(false);
      })
      .catch((err) => {
        if (!mountedRef.current) return;
        setError(err.message);
        setLoading(false);
      });
  }, [buildUrl]);

  // Optimistic like
  const toggleLike = useCallback((postId: string, userId: string) => {
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        const likedBy = p.likedBy || [];
        const isLiked = likedBy.includes(userId);
        return {
          ...p,
          likes: isLiked ? p.likes - 1 : p.likes + 1,
          likedBy: isLiked ? likedBy.filter((id) => id !== userId) : [...likedBy, userId],
        };
      })
    );
    fetch("/api/feed", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: postId, action: "like", userId }),
    }).catch(() => {});
  }, []);

  // Optimistic comment
  const addComment = useCallback((postId: string, userId: string, authorName: string, content: string) => {
    const newComment = { authorId: userId, authorName, content, createdAt: new Date().toISOString() };
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        return { ...p, comments: [newComment, ...p.comments], commentsCount: p.commentsCount + 1 };
      })
    );
    fetch("/api/feed", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: postId, action: "comment", userId, comment: { authorName, content } }),
    }).catch(() => {});
  }, []);

  // Add new post to top (optimistic)
  const prependPost = useCallback((post: FeedPostData) => {
    setPosts((prev) => [post, ...prev]);
  }, []);

  const updatePost = useCallback((postId: string, patch: Partial<FeedPostData>) => {
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, ...patch } : p))
    );
  }, []);

  const removePost = useCallback((postId: string) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
  }, []);

  return {
    posts,
    loading,
    loadingMore,
    hasMore,
    error,
    loadMore,
    refresh,
    toggleLike,
    addComment,
    prependPost,
    updatePost,
    removePost,
  };
}

export interface FeedPostData {
  id: string;
  content: string;
  images?: string[];
  authorId: string;
  author?: {
    id: string;
    name: string;
    avatar?: string;
    role: "customer" | "shop_owner";
    shopId?: string | null;
    shopLocationId?: string | null;
    isShopVerified?: boolean;
  };
  locationId?: string;
  likes: number;
  likedBy?: string[];
  comments: Array<{
    authorId?: string;
    authorName?: string;
    content: string;
    createdAt: string;
  }>;
  commentsCount: number;
  shares: number;
  isPromotion: boolean;
  unavailable?: boolean;
  unavailableMessage?: string;
  postType?: "promotion" | "product_arrival" | "price_drop" | "customer_request" | "customer_review" | "shop_announcement" | "demand_signal" | "general";
  product?: {
    id?: string;
    name: string;
    price: number;
    originalPrice?: number;
    discount?: number;
    image: string;
    shopId: string;
    unavailable?: boolean;
  };
  createdAt: string;
  updatedAt: string;
}

export async function createFeedPost(data: Record<string, unknown>) {
  const res = await fetch("/api/feed", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const result = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(result?.error || "Failed to create post");
  // Shop profile and location pages read the feed through this cache.
  invalidateClientCache("/api/feed");
  return result;
}

export async function updateFeedPost(
  postId: string,
  data: { content: string; images?: string[]; locationId?: string | null }
) {
  const res = await fetch(`/api/feed/${encodeURIComponent(postId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const result = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(result?.error || "Failed to update post");
  invalidateClientCache("/api/feed");
  return result;
}

export async function deleteFeedPost(postId: string) {
  const res = await fetch(`/api/feed/${encodeURIComponent(postId)}`, {
    method: "DELETE",
  });
  const result = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(result?.error || "Failed to delete post");
  invalidateClientCache("/api/feed");
  return result;
}

export async function editFeedComment(postId: string, commentId: string, content: string) {
  const res = await fetch("/api/feed", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: postId, action: "edit_comment", commentId, content }),
  });
  const result = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(result?.error || "Failed to update comment");
  invalidateClientCache("/api/feed");
  return result;
}

export async function deleteFeedComment(postId: string, commentId: string) {
  const res = await fetch("/api/feed", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: postId, action: "delete_comment", commentId }),
  });
  const result = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(result?.error || "Failed to delete comment");
  invalidateClientCache("/api/feed");
  return result;
}

export async function likeFeedPost(postId: string, userId: string) {
  const res = await fetch("/api/feed", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: postId, action: "like", userId }),
  });
  return res.json();
}

export async function commentFeedPost(postId: string, userId: string, authorName: string, content: string) {
  const res = await fetch("/api/feed", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: postId, action: "comment", userId, comment: { authorName, content } }),
  });
  return res.json();
}

// ── Post detail (comments, replies, reactions, shares) ──
export interface FeedCommentData {
  id: string;
  authorId?: string;
  authorName: string;
  authorAvatar?: string;
  content: string;
  createdAt: string;
  parentId?: string | null;
  likes: string[];
  dislikes: string[];
}

export interface FeedPersonData {
  id: string;
  name: string;
  avatar?: string;
  role: string;
  isShopVerified?: boolean;
}

export interface FeedPostDetailData {
  id: string;
  content: string;
  images?: string[];
  authorId: string;
  author?: { id: string; name: string; avatar?: string; role: string; isShopVerified?: boolean } | null;
  locationId?: string;
  likes: number;
  likedBy: string[];
  likers: FeedPersonData[];
  shares: number;
  sharedBy: FeedPersonData[];
  comments: FeedCommentData[];
  commentsCount: number;
  isPromotion: boolean;
  postType?: string;
  product?: FeedPostData["product"];
  createdAt: string;
  updatedAt: string;
}

/** Full post with comments, reactions and share records for the post page. */
export function useFeedPostDetail(postId: string | null) {
  const url = postId ? `/api/feed/${encodeURIComponent(postId)}` : null;
  const [post, setPost] = useState<FeedPostDetailData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;

    fetch(url)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || "Failed to load post");
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        setPost(data.post || null);
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load post");
      })
      .finally(() => {
        if (!cancelled) setLoadedUrl(url);
      });

    return () => { cancelled = true; };
  }, [url]);

  const loading = Boolean(url) && loadedUrl !== url;
  return { post, setPost, loading, error };
}

export async function addFeedComment(
  postId: string,
  userId: string,
  content: string,
  parentId?: string | null,
) {
  const res = await fetch("/api/feed", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: postId, action: "comment", userId, comment: { content, parentId: parentId || null } }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Failed to post comment");
  return data as { commentsCount: number; comment: FeedCommentData | null };
}

export async function reactToFeedComment(
  postId: string,
  commentId: string,
  userId: string,
  reaction: "like" | "dislike",
) {
  const res = await fetch("/api/feed", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: postId, action: "comment_reaction", userId, commentId, reaction }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Failed to react to comment");
  return data as { likes: number; dislikes: number; liked: boolean; disliked: boolean };
}

// ── Chat ──
export function useChats(userId: string | null) {
  return useFetch<{ chats: ChatData[]; totalUnread: number }>(userId ? `/api/chat?userId=${userId}` : null, [userId]);
}

export function useChatMessages(chatId: string | null) {
  return useFetch<{ messages: MessageData[] }>(chatId ? `/api/chat?chatId=${chatId}` : null, [chatId]);
}

export interface ChatData {
  id: string;
  type: "general";
  participants: Array<{ id: string; name: string; avatar?: string; role: string }>;
  otherParticipant?: { id: string; name: string; avatar?: string; role: string; shopId?: string; phone?: string; lastActiveAt?: string | null } | null;
  lastMessage?: { id: string; content: string; senderId: string; type?: string; isRead?: boolean; readBy?: string[]; timestamp: string } | null;
  lastMessageTime: string;
  unreadCount?: number;
  isActive: boolean;
  createdAt: string;
}

export interface MessageData {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  senderRole: "customer" | "shop_owner";
  content: string;
  type: "text" | "image" | "file" | "voice" | "system";
  isRead: boolean;
  readBy: string[];
  replyTo?: { messageId: string; content: string; senderName: string };
  timestamp: string;
}

export async function sendMessage(data: {
  chatId: string;
  senderId: string;
  senderName: string;
  senderRole: "customer" | "shop_owner";
  content: string;
  type?: string;
  replyTo?: { messageId: string; content: string; senderName: string };
}) {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to send message (${res.status})`);
  }
  return res.json();
}

export async function createChat(data: {
  type?: string;
  participants: string[];
  /** Pin the chat to what it was opened from. */
  orderId?: string;
  productId?: string;
}) {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to create chat (${res.status})`);
  }
  return res.json();
}

// ── Locations ──
export function useLocations(params?: { search?: string; specialty?: string }) {
  const searchParams = new URLSearchParams();
  if (params?.search) searchParams.set("search", params.search);
  if (params?.specialty && params.specialty !== "all") searchParams.set("specialty", params.specialty);

  const qs = searchParams.toString();
  const url = `/api/locations${qs ? `?${qs}` : ""}`;

  return useFetch<{ locations: LocationData[] }>(url, [params?.search, params?.specialty]);
}

export function useLocation(slugOrId: string | null) {
  return useFetch<{ location: LocationData }>(slugOrId ? `/api/locations?slug=${slugOrId}` : null, [slugOrId]);
}

export interface LocationData {
  id: string;
  name: string;
  slug?: string;
  description: string;
  image: string;
  shopCount: number;
  userCount: number;
  rating: number;
  specialties: string[];
  hours: string;
  contact: string;
  totalViews?: number;
  /** Total products listed by shops in this location. */
  productCount?: number;
  coordinates?: { lat: number; lng: number };
  /** Product images from shops in this location, for previews. */
  previewProducts?: ProductData[];
}

// ── Search ──
export function useSearch(query: string) {
  const url = query.trim().length > 0 ? `/api/search?q=${encodeURIComponent(query)}` : null;
  return useFetch<{ products: Array<{ id: string; name: string; price: number; shopName: string; shopId: string }>; shops: Array<{ id: string; name: string; specialties: string[] }>; locations: Array<{ id: string; name: string; slug: string }> }>(url, [query]);
}

// ── Notifications ──
export function useNotifications(userId: string | null) {
  return useFetch<{ notifications: NotificationData[]; unreadCount: number }>(
    userId ? `/api/notifications?userId=${userId}` : null,
    [userId]
  );
}

export interface NotificationData {
  id: string;
  userId: string;
  type: "deal" | "message" | "like" | "comment" | "review" | "shop" | "order" | "system";
  title: string;
  message: string;
  isRead: boolean;
  actionUrl?: string;
  createdAt: string;
}

export async function markNotificationsRead(userId: string) {
  const res = await fetch("/api/notifications", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId, action: "markAllRead" }),
  });
  return res.json();
}

// ── Analytics ──
export function useAnalytics(shopId: string | null) {
  return useFetch<AnalyticsData>(shopId ? `/api/analytics?shopId=${shopId}` : null, [shopId]);
}

export interface AnalyticsData {
  stats: {
    totalProducts: number;
    totalViews: number;
    totalOrders: number;
    /** Orders where the goods changed hands (delivered or completed). */
    totalSales: number;
    totalRevenue: number;
    /** Revenue minus the cost price of what sold. */
    totalProfit: number;
    /** Money currently tied up in stock on the shelves. */
    capital: number;
    avgOrderValue: number;
    conversionRate: number;
    totalStock: number;
    shopRating?: number;
    shopReviews?: number;
    shopTotalViews?: number;
    responseRate?: number;
    avgResponseTime?: number;
  };
  ordersByStatus: Record<string, number>;
  recentOrders: Array<{
    id: string;
    customer: string;
    products: string;
    total: number;
    status: string;
    paymentMethod?: string;
    createdAt: string;
  }>;
  topProducts: Array<{
    id: string;
    name: string;
    price: number;
    views: number;
    stock: number;
    rating: number;
    reviews: number;
  }>;
  /** Completed orders, newest first: what sold, for how much, when, and to whom. */
  recentSales: Array<{
    id: string;
    customer: string;
    items: Array<{ name: string; quantity: number; price: number }>;
    units: number;
    total: number;
    createdAt: string;
  }>;
  salesSummary: {
    today: { count: number; revenue: number };
    week: { count: number; revenue: number };
  };
  topSellingProducts: Array<{
    id: string;
    name: string;
    sold: number;
    price: number;
  }>;
  /** Last six months, oldest first. */
  salesTrend: Array<{
    month: string;
    label: string;
    revenue: number;
    count: number;
  }>;
  salesByCategory: Array<{
    category: string;
    revenue: number;
    units: number;
  }>;
  customers: {
    total: number;
    repeat: number;
    newThisMonth: number;
    avgSpend: number;
  };
}

// ── Auth helpers ──
export async function registerUser(data: {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  role: string;
  location?: string;
}) {
  const res = await fetch("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  return res.json();
}

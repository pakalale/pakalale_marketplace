"use client";

import { useState, useEffect, useCallback, useRef } from "react";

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
function invalidateClientCache(prefix?: string): void {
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
// Every caller's inputs are part of the URL, so the URL alone decides when to refetch.
function useFetch<T>(url: string | null) {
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

  // A new URL shows its cached answer (or loading) straight away. Done while
  // rendering, so the last URL's data never shows for a frame and the effect
  // below only has to fetch.
  const [shownUrl, setShownUrl] = useState(url);
  if (shownUrl !== url) {
    setShownUrl(url);
    const cached = url ? getCachedData<T>(url) : null;
    setData(cached);
    setLoading(Boolean(url) && !cached);
    setError(null);
  }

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
    (forceRefresh = false): Promise<void> => {
      if (!url) return Promise.resolve();
      // Fresh cached data is already on screen; only refetch when it's stale.
      if (!forceRefresh && getCachedData<T>(url) && !isStale(url)) return Promise.resolve();

      // State changes only once the answer is in, and only if this URL is
      // still the one on screen.
      const current = () => mountedRef.current && urlRef.current === url;
      return fetchWithDedupe<T>(url).then(
        (json) => {
          setCachedData(url, json);
          if (!current()) return;
          setData(json);
          setError(null);
          setLoading(false);
        },
        (e: unknown) => {
          if (!current()) return;
          setError(e instanceof Error ? e.message : "Unknown error");
          setLoading(false);
        },
      );
    },
    [url]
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

// ── Shops ──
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

  return useFetch<{ views: ShopVisitorData[] }>(url);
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

// ── Orders ──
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

// ── Feed ──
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
  return useFetch<{ chats: ChatData[]; totalUnread: number }>(userId ? `/api/chat?userId=${userId}` : null);
}

export function useChatMessages(chatId: string | null) {
  return useFetch<{ messages: MessageData[] }>(chatId ? `/api/chat?chatId=${chatId}` : null);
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

// ── Notifications ──
export function useNotifications(userId: string | null) {
  return useFetch<{ notifications: NotificationData[]; unreadCount: number }>(
    userId ? `/api/notifications?userId=${userId}` : null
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


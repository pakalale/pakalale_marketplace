"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  MapPin, Store, Calendar, Loader2,
  MessageCircle, Package, Star
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import VerifiedBadge from "@/components/VerifiedBadge";
import ImageViewerModal from "@/components/ImageViewerModal";
import ImageWithFallback from "@/components/ImageWithFallback";
import FeedPost from "@/components/FeedPost";
import { useAuthStore } from "@/store/authStore";
import { createChat, useInfiniteFeed } from "@/hooks/useApi";
import { formatTimeAgo } from "@/lib/formatTime";
import { DEFAULT_SHOP_COVER } from "@/lib/placeholders";

interface UserProfile {
  id: string;
  firstName: string;
  lastName: string;
  avatar?: string;
  role: string;
  isVerified: boolean;
  location?: string;
  phone?: string;
  bio?: string;
  createdAt: string;
}

interface UserShop {
  id: string;
  name: string;
  description?: string;
  profileImage?: string;
  coverImage?: string;
  specialties: string[];
  rating?: number;
  totalReviews: number;
  locationId?: string;
  status: string;
}

interface ShopReview {
  id: string;
  customerId: string;
  customerName: string;
  customerAvatar?: string;
  productId?: string | null;
  productName?: string;
  rating: number;
  comment: string | null;
  createdAt: string;
}

export default function ProfilePage() {
  const { userId } = useParams<{ userId: string }>();
  const router = useRouter();
  const { user: currentUser } = useAuthStore();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [shop, setShop] = useState<UserShop | null>(null);
  const { posts, loading: postsLoading, loadingMore, hasMore, error: postsError, loadMore, toggleLike, updatePost, removePost } =
    useInfiniteFeed({ authorId: userId, userId: currentUser?.id, mode: "chronological" });
  const [reviewData, setReviewData] = useState<{
    shopId: string;
    reviews: ShopReview[];
    total: number | null;
    avgRating: number | null;
  } | null>(null);
  const [reviewErrorShopId, setReviewErrorShopId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerImages, setViewerImages] = useState<string[]>([]);
  const [viewerIndex, setViewerIndex] = useState(0);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    Promise.all([
      fetch(`/api/user/profile?userId=${userId}`).then((r) => r.json()),
      fetch(`/api/shops?ownerId=${userId}`).then((r) => r.json()),
    ]).then(([profileData, shopsData]) => {
      if (!active) return;
      setProfile(profileData.user || null);
      setShop(shopsData.shops?.[0] || null);
    }).catch(() => {}).finally(() => {
      if (!active) return;
      setLoadedUserId(userId);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!shop?.id) return;
    let active = true;
    const shopId = shop.id;
    fetch(`/api/reviews?shopId=${shopId}&limit=20`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load shop reviews");
        return response.json();
      })
      .then((data) => {
        if (!active) return;
        setReviewData({
          shopId,
          reviews: Array.isArray(data.reviews) ? data.reviews : [],
          total: typeof data.total === "number" ? data.total : null,
          avgRating: typeof data.avgRating === "number" ? data.avgRating : null,
        });
        setReviewErrorShopId(null);
      })
      .catch(() => {
        if (active) setReviewErrorShopId(shopId);
      });
    return () => {
      active = false;
    };
  }, [shop?.id]);

  const currentReviewData = reviewData?.shopId === shop?.id ? reviewData : null;
  const reviews = currentReviewData?.reviews || [];
  const reviewCount = currentReviewData?.total ?? null;
  const averageRating = currentReviewData?.avgRating ?? null;
  const reviewsLoading = Boolean(shop?.id && !currentReviewData && reviewErrorShopId !== shop.id);
  const reviewsError = Boolean(shop?.id && reviewErrorShopId === shop.id);
  const profileLoading = loading || loadedUserId !== userId;

  const handleContact = async (shopOwnerId: string = userId || "") => {
    if (!currentUser?.id || !shopOwnerId) return;
    try {
      const chatsRes = await fetch(`/api/chat?userId=${currentUser.id}`);
      const chatsData = await chatsRes.json();
      const existing = (chatsData.chats || []).find(
        (c: { participants: { id: string }[] }) => c.participants.some((p: { id: string }) => p.id === shopOwnerId)
      );
      if (existing) {
        router.push(`/customer/chat?chatId=${existing.id}`);
      } else {
        const res = await createChat({ type: "general", participants: [currentUser.id, shopOwnerId] });
        router.push(res?.chat?.id ? `/customer/chat?chatId=${res.chat.id}` : "/customer/chat");
      }
    } catch (e) {
      console.error("Failed to start chat:", e);
    }
  };

  const handleLike = (postId: string) => {
    if (!currentUser?.id) {
      router.push("/login");
      return;
    }
    toggleLike(postId, currentUser.id);
  };

  const handleShare = (postId: string) => {
    const url = `${window.location.origin}/post/${postId}`;
    if (navigator.share) navigator.share({ title: "Pakalale Post", url }).catch(() => {});
    else if (navigator.clipboard) navigator.clipboard.writeText(url).catch(() => {});
    fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "feed_share", targetId: postId, userId: currentUser?.id }),
    }).catch(() => {});
  };

  const openViewer = (images: string[], index: number) => {
    setViewerImages(images);
    setViewerIndex(index);
    setViewerOpen(true);
  };

  // Skeleton while loading
  if (profileLoading) {
    return (
      <div className="min-h-screen bg-background">
        <div className="h-14" />
        <div className="px-4 py-5 space-y-4 max-w-3xl mx-auto">
          <div className="bg-card border border-border rounded-lg overflow-hidden">
            <div className="bg-gradient-to-r from-primary/10 to-amber-golden/10 p-6">
              <div className="flex items-center gap-4">
                <Skeleton className="h-20 w-20 rounded-full" />
                <div className="space-y-2 flex-1">
                  <Skeleton className="h-5 w-32" />
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-2 w-24" />
                </div>
              </div>
            </div>
            <div className="p-4 space-y-3">
              <Skeleton className="h-3 w-full" />
              <div className="flex gap-4"><Skeleton className="h-10 flex-1" /><Skeleton className="h-10 flex-1" /></div>
            </div>
          </div>
          {[1, 2].map((i) => (
            <div key={i} className="bg-card border border-border rounded-lg p-4 space-y-3">
              <div className="flex items-center gap-2.5"><Skeleton className="h-10 w-10 rounded-full" /><div className="space-y-1.5 flex-1"><Skeleton className="h-3 w-24" /><Skeleton className="h-2 w-16" /></div></div>
              <Skeleton className="h-3 w-full" /><Skeleton className="h-3 w-3/4" />
              <Skeleton className="h-48 w-full rounded-lg" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-sm text-muted-foreground">Profile not found</p>
      </div>
    );
  }

  const isShopOwner = profile.role === "shop_owner";
  const isCurrentUser = currentUser?.id === userId;

  return (
    <div className="min-h-screen bg-background">
      <div className="h-14" />
      <div className="px-4 py-5 space-y-4 max-w-3xl mx-auto">
        {/* Profile Card */}
        <Card className="bg-card border-border overflow-hidden">
          <div className="bg-gradient-to-r from-primary/10 via-primary/5 to-amber-golden/10 p-6">
            <div className="flex items-center gap-4">
              <button
                onClick={() => profile.avatar && openViewer([profile.avatar], 0)}
                className="shrink-0 cursor-pointer"
              >
                <Avatar className="h-20 w-20 border-2 border-background cursor-pointer">
                  <AvatarImage src={profile.avatar} alt={profile.firstName} className="cursor-pointer" />
                  <AvatarFallback className="bg-gradient-to-br from-primary to-amber-golden text-primary-foreground text-xl cursor-pointer">
                    {profile.firstName?.[0]}{profile.lastName?.[0]}
                  </AvatarFallback>
                </Avatar>
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-bold truncate">
                    {profile.firstName} {profile.lastName}
                  </h1>
                  {profile.isVerified && <VerifiedBadge size="md" />}
                </div>
                <div className="flex items-center gap-2 mt-1">
                  <Badge variant="secondary" className="text-[10px] capitalize">
                    {isShopOwner ? "Shop Owner" : "Customer"}
                  </Badge>
                  {profile.location && (
                    <span className="text-xs text-muted-foreground flex items-center gap-1">
                      <MapPin className="h-3 w-3" />{profile.location}
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-muted-foreground mt-1 flex items-center gap-1">
                  <Calendar className="h-3 w-3" />
                  Joined {new Date(profile.createdAt).toLocaleDateString("en-ZM", { month: "short", year: "numeric" })}
                </p>
              </div>
            </div>
          </div>

          <div className="p-4 space-y-3">
            {profile.bio && (
              <p className="text-sm text-muted-foreground leading-relaxed">{profile.bio}</p>
            )}

            <div className="flex gap-4 text-center">
              <div className="flex-1">
                <p className="text-lg font-bold">{posts.length}</p>
                <p className="text-[10px] text-muted-foreground">Posts</p>
              </div>
              {isShopOwner && shop && (
                <>
                  <div className="flex-1">
                    <p className="text-lg font-bold">{averageRating ?? shop.rating ?? "—"}</p>
                    <p className="text-[10px] text-muted-foreground">Rating</p>
                  </div>
                  <div className="flex-1">
                    <p className="text-lg font-bold">{reviewCount ?? shop.totalReviews}</p>
                    <p className="text-[10px] text-muted-foreground">Reviews</p>
                  </div>
                </>
              )}
            </div>

            {!isCurrentUser && (
              <div className="flex gap-2">
                <Button onClick={() => handleContact()} className="flex-1 bg-primary text-primary-foreground hover:bg-primary/90" size="sm">
                  <MessageCircle className="h-4 w-4 mr-1.5" /> Message
                </Button>
                {isShopOwner && shop && (
                  <Button
                    onClick={() => router.push(`/customer/locations/${shop.locationId || "soweto"}?shopId=${shop.id}`)}
                    variant="outline" size="sm" className="flex-1"
                  >
                    <Store className="h-4 w-4 mr-1.5" /> Visit Shop
                  </Button>
                )}
              </div>
            )}
          </div>
        </Card>

        {/* Shop Card */}
        {isShopOwner && shop && (
          <Card
            className="bg-card border-border cursor-pointer hover:border-primary/20 transition-colors"
            onClick={() => router.push(`/customer/locations/${shop.locationId || "soweto"}?shopId=${shop.id}`)}
          >
            <ImageWithFallback src={shop.coverImage} fallbackSrc={DEFAULT_SHOP_COVER} alt={`${shop.name} cover`} className="h-24 w-full object-cover" />
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-muted">
                  <ImageWithFallback src={shop.profileImage} fallbackSrc={DEFAULT_SHOP_COVER} alt={shop.name} className="h-full w-full object-cover" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h3 className="font-semibold text-sm truncate">{shop.name}</h3>
                    {shop.status === "verified" && <VerifiedBadge size="sm" />}
                  </div>
                  <div className="flex items-center gap-2 mt-0.5 text-[10px] text-muted-foreground">
                    <div className="flex items-center gap-0.5">
                      <Star className="h-2.5 w-2.5 fill-yellow-400 text-yellow-400" />
                      <span>{averageRating ?? shop.rating ?? "—"} · {reviewCount ?? shop.totalReviews} reviews</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {shop.specialties.slice(0, 3).map((s) => (
                      <Badge key={s} variant="secondary" className="text-[8px] h-3.5">{s}</Badge>
                    ))}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {isShopOwner && shop && (
          <Card className="bg-card border-border">
            <CardContent className="space-y-3 p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                  <Star className="h-4 w-4 text-brand" />
                  Customer reviews
                </h3>
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Star className="h-3 w-3 fill-yellow-400 text-yellow-400" aria-hidden="true" />
                  {averageRating ?? shop.rating ?? "—"} · {reviewCount ?? shop.totalReviews}
                </span>
              </div>
              {reviewsLoading ? (
                <div className="flex justify-center py-4">
                  <Loader2 className="h-5 w-5 animate-spin text-brand" />
                </div>
              ) : reviewsError ? (
                <p className="text-xs text-muted-foreground">Shop reviews could not be loaded.</p>
              ) : reviews.length === 0 ? (
                <p className="text-xs text-muted-foreground">No customer reviews yet.</p>
              ) : (
                <ul className="space-y-3">
                  {reviews.map((review) => (
                    <li key={review.id} className="border-t border-border pt-3 first:border-t-0 first:pt-0">
                      <div className="flex items-center gap-2">
                        <Avatar className="h-7 w-7">
                          <AvatarImage src={review.customerAvatar} alt={review.customerName} />
                          <AvatarFallback className="bg-primary/10 text-[10px] text-brand">
                            {review.customerName?.[0] || "C"}
                          </AvatarFallback>
                        </Avatar>
                        <span className="truncate text-xs font-medium">{review.customerName}</span>
                        <time className="ml-auto shrink-0 text-[10px] text-muted-foreground" dateTime={review.createdAt}>
                          {formatTimeAgo(review.createdAt)}
                        </time>
                      </div>
                      <div className="mt-1 flex items-center gap-0.5" aria-label={`${review.rating} out of 5 stars`}>
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            aria-hidden="true"
                            className={`h-3 w-3 ${star <= review.rating ? "fill-yellow-400 text-yellow-400" : "text-muted-foreground/50"}`}
                          />
                        ))}
                      </div>
                      {review.productName && (
                        <p className="mt-1 text-[11px] font-medium text-muted-foreground">{review.productName}</p>
                      )}
                      {review.comment && (
                        <p className="mt-1 whitespace-pre-wrap break-words text-xs text-muted-foreground">{review.comment}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}

        <div>
          <h3 className="text-sm font-semibold mb-3 flex items-center gap-1.5">
            <Package className="h-4 w-4 text-brand" />
            Posts ({posts.length})
          </h3>
          {postsLoading && posts.length === 0 ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-brand" />
            </div>
          ) : postsError && posts.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">Posts could not be loaded.</div>
          ) : posts.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <Package className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No posts yet</p>
            </div>
          ) : (
            <div className="space-y-4">
              {posts.map((post) => (
                <FeedPost
                  key={post.id}
                  post={post}
                  onLike={handleLike}
                  onShare={handleShare}
                  onContactShop={handleContact}
                  onUpdate={updatePost}
                  onDelete={removePost}
                  currentUserId={currentUser?.id}
                  currentUserRole={currentUser?.role as "customer" | "shop_owner" | "admin" | undefined}
                />
              ))}
              {postsError && (
                <p className="text-center text-xs text-muted-foreground">Could not load additional posts.</p>
              )}
              {hasMore && (
                <Button
                  variant="outline"
                  className="w-full"
                  disabled={loadingMore}
                  onClick={loadMore}
                >
                  {loadingMore ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  {loadingMore ? "Loading posts..." : "Load more posts"}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Image Viewer */}
      <ImageViewerModal
        isOpen={viewerOpen}
        onClose={() => setViewerOpen(false)}
        images={viewerImages}
        initialIndex={viewerIndex}
        alt="Post image"
      />
    </div>
  );
}

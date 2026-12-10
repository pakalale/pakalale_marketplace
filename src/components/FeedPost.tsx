"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Heart,
  MessageSquare,
  Share,
  ShoppingBag,
  ShoppingCart,
  MapPin,
  Clock,
  Loader2,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import toast from "react-hot-toast";
import { toastAddedToCart, toastProductUnavailable } from "@/lib/toast";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import MarketplaceImage from "@/components/MarketplaceImage";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import ContactModal from "./ContactModal";
import ImageViewerModal from "./ImageViewerModal";
import MediaCollage from "./MediaCollage";
import EditPostDialog from "./post/EditPostDialog";
import VerifiedBadge from "./VerifiedBadge";
import { cn } from "@/lib/utils";
import { formatTimeAgo } from "@/lib/formatTime";
import { rememberFeedPosition } from "@/lib/scrollMemory";
import { deleteFeedPost, type FeedPostData, type ProductData } from "@/hooks/useApi";
import { useCartStore } from "@/store/cartStore";
import { useWishlistStore } from "@/store/wishlistStore";
import { useHydrated } from "@/hooks/useHydrated";

const VIDEO_EXTENSIONS = ["mp4", "webm", "mov", "avi", "mkv"];
function isVideoUrl(url: string): boolean {
  try {
    const ext = url.split(".").pop()?.split("?")[0]?.toLowerCase();
    if (ext && VIDEO_EXTENSIONS.includes(ext)) return true;
    if (url.includes("/video/upload/")) return true;
    return false;
  } catch {
    return false;
  }
}

interface FeedPostProps {
  post: FeedPostData;
  onLike: (postId: string) => void;
  onShare: (postId: string) => void;
  onContactShop: (shopOwnerId: string) => void;
  onUpdate?: (postId: string, patch: Partial<FeedPostData>) => void;
  onDelete?: (postId: string) => void;
  currentUserId?: string;
  currentUserRole?: "customer" | "shop_owner" | "admin";
}

export default function FeedPost({
  post,
  onLike,
  onShare,
  onContactShop,
  onUpdate,
  onDelete,
  currentUserId,
  currentUserRole,
}: FeedPostProps) {
  const router = useRouter();
  const addItem = useCartStore((state) => state.addItem);
  const hydrated = useHydrated();
  const savedInStore = useWishlistStore((state) =>
    state.items.some((item) => item.id === (post.product?.id || post.id))
  );
  // Persisted wishlist is only readable after hydration; avoid a blank flash of unsaved hearts.
  const saved = hydrated && savedInStore;
  const toggleSaved = useWishlistStore((state) => state.toggle);
  const [showContactModal, setShowContactModal] = useState(false);
  const [likeAnimating, setLikeAnimating] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [editOpen, setEditOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [expandedText, setExpandedText] = useState(false);
  // Lazy-mount flags: only render modals after first open
  const [contactMounted, setContactMounted] = useState(false);
  const [viewerMounted, setViewerMounted] = useState(false);

  const profileBase = currentUserRole === "shop_owner" ? "/shop/profile" : "/customer/profile";

  // Single-video auto-play when in viewport
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          video.play().catch(() => {});
        } else {
          video.pause();
        }
      },
      { threshold: 0.5 }
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  const isLiked = currentUserId ? (post.likedBy || []).includes(currentUserId) : false;
  const [promotionEnded, setPromotionEnded] = useState(false);
  const [endingPromotion, setEndingPromotion] = useState(false);
  const unavailable = Boolean(post.unavailable || post.product?.unavailable);
  const hasPromotionPricing = !unavailable && !promotionEnded && (post.isPromotion || post.postType === "promotion");
  const ownsPost = Boolean(currentUserId && (post.author?.id === currentUserId || post.authorId === currentUserId));
  const canModifyPost = ownsPost || currentUserRole === "admin";
  const isEdited =
    post.updatedAt &&
    post.createdAt &&
    new Date(post.updatedAt).getTime() - new Date(post.createdAt).getTime() > 5000;

  const handleEndPromotion = async () => {
    if (!window.confirm("End this promotion and go back to your normal price?")) return;
    setEndingPromotion(true);
    try {
      const response = await fetch("/api/feed", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: post.id, action: "end_promotion" }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Couldn't end the promotion");
      setPromotionEnded(true);
      toast.success("Promotion ended — the product is back at its normal price");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't end the promotion");
    } finally {
      setEndingPromotion(false);
    }
  };

  const handleDeletePost = async () => {
    if (!window.confirm("Delete this post? This action cannot be undone.")) return;
    setDeleting(true);
    try {
      await deleteFeedPost(post.id);
      toast.success("Post deleted");
      onDelete?.(post.id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't delete post");
    } finally {
      setDeleting(false);
    }
  };

  const handleLike = () => {
    setLikeAnimating(true);
    setTimeout(() => setLikeAnimating(false), 400);
    onLike(post.id);
  };

  const openComments = () => {
    if (!currentUserId) {
      router.push("/login");
      return;
    }
    rememberFeedPosition();
    router.push(`/post/${post.id}`);
  };

  const openPeople = (kind: "likes" | "shares") => {
    if (!currentUserId) {
      router.push("/login");
      return;
    }
    rememberFeedPosition();
    router.push(`/post/${post.id}/${kind}`);
  };

  const shopId = post.product?.shopId || post.author?.shopId || post.author?.id || "";
  const saveableProduct: ProductData | null = post.product
    ? {
        id: post.product.id || post.id,
        name: post.product.name,
        description: "",
        price: post.product.price,
        originalPrice: hasPromotionPricing ? post.product.originalPrice : undefined,
        discount: hasPromotionPricing ? post.product.discount : undefined,
        images: post.product.image ? [post.product.image] : [],
        category: "",
        stock: 99,
        isAvailable: true,
        shopId,
        views: 0,
        rating: 0,
        reviews: 0,
        createdAt: post.createdAt,
        updatedAt: post.updatedAt,
      }
    : null;

  const handleAddToCart = () => {
    if (!post.product) return;
    if (!shopId) {
      toastProductUnavailable();
      return;
    }
    addItem({
      productId: post.product.id || post.id,
      name: post.product.name,
      image: post.product.image || undefined,
      price: post.product.price,
      originalPrice: hasPromotionPricing ? post.product.originalPrice : undefined,
      stock: 99,
      shopId,
      shopName: post.author?.name,
    });
    toastAddedToCart(post.product.name);
  };

  const handleNotifyAvailable = async () => {
    if (!post.product?.shopId || !post.product?.id) return;
    try {
      const res = await fetch("/api/shop-availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shopId: post.product.shopId, productId: post.product.id, notify: true }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Request failed");
      toast.success("Availability notification request registered");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to register availability request");
    }
  };

  const longContent = post.content.length > 420;
  const visibleContent = longContent && !expandedText ? `${post.content.slice(0, 420)}...` : post.content;

  return (
    <Card className="bg-card border-border overflow-hidden">
      {/* Header */}
      <div className="p-3 sm:p-4 border-b border-border">
        <div className="flex items-start gap-2.5">
          <div
            className="relative shrink-0 cursor-pointer"
            onClick={() => {
              if (post.author?.id) {
                router.push(`${profileBase}/${post.author.id}`);
              }
            }}
          >
            <Avatar className="h-10 w-10">
              <AvatarImage src={post.author?.avatar} alt={post.author?.name} />
              <AvatarFallback className="bg-gradient-to-br from-primary to-amber-golden text-primary-foreground text-sm">
                {post.author?.name?.charAt(0) || "?"}
              </AvatarFallback>
            </Avatar>
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3
                className="font-semibold text-sm truncate cursor-pointer hover:underline"
                onClick={() => {
                  if (post.author?.id) {
                    router.push(`${profileBase}/${post.author.id}`);
                  }
                }}
              >
                {post.author?.name || "Unknown"}
              </h3>
              {post.author?.role === "shop_owner" && (
                <Badge variant="secondary" className="text-[10px] h-5 bg-primary/10 text-brand">Shop</Badge>
              )}
              {post.author?.isShopVerified && <VerifiedBadge size="sm" />}
            </div>
            <div className="flex items-center gap-1 text-[11px] text-muted-foreground mt-0.5 flex-wrap">
              <Clock className="h-3 w-3 shrink-0" />
              <span>{formatTimeAgo(post.createdAt)}</span>
              {isEdited && <span className="text-[10px] opacity-80">· Edited</span>}
              {post.locationId && (
                <>
                  <span className="hidden sm:inline">·</span>
                  <MapPin className="h-3 w-3 shrink-0" />
                  <span className="truncate">{post.locationId}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {(post.isPromotion || post.postType === "product_arrival" || post.postType === "shop_announcement") && !unavailable && (
              <div className="flex items-center gap-1 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                <span className="text-sm">{post.postType === "product_arrival" ? "✦" : post.postType === "shop_announcement" ? "★" : "🔥"}</span>
                <span className="text-[10px] font-semibold text-emerald-500">
                  {post.postType === "product_arrival" ? "New arrival" : post.postType === "shop_announcement" ? "Featured" : "Price drop"}
                </span>
              </div>
            )}

            {canModifyPost && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label="Post options"
                  disabled={deleting}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
                >
                  {deleting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <MoreHorizontal className="h-4 w-4" />
                  )}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-40">
                  <DropdownMenuItem onClick={() => setEditOpen(true)}>
                    <Pencil className="mr-2 h-3.5 w-3.5" />
                    Edit post
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={handleDeletePost}>
                    <Trash2 className="mr-2 h-3.5 w-3.5" />
                    Delete post
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
      </div>

      {unavailable && post.unavailableMessage && (
        <div className="mx-3 sm:mx-4 mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-amber-700">
          {post.unavailableMessage}
        </div>
      )}

      {/* Content */}
      <div className="p-3 sm:p-4">
        <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">{visibleContent}</p>
        {longContent && (
          <button
            type="button"
            onClick={() => setExpandedText((prev) => !prev)}
            className="mt-1 text-xs font-semibold text-brand hover:underline"
          >
            {expandedText ? "See less" : "See more"}
          </button>
        )}

        {post.product && (
          <div className="mt-3 bg-muted/50 rounded-lg p-3 border border-border">
            {post.postType && post.postType !== "general" && (
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-brand">
                {post.postType === "product_arrival" ? "Just added to inventory" : post.postType === "shop_announcement" ? "Shop spotlight" : post.postType === "promotion" ? "Limited-time price" : ""}
              </p>
            )}
            <div className="flex items-center gap-3">
              <div className="w-14 h-14 bg-muted rounded-lg flex items-center justify-center shrink-0 overflow-hidden">
                {post.product.image ? (
                  <MarketplaceImage src={post.product.image} alt="" className="h-full w-full" fit="cover" />
                ) : (
                  <ShoppingBag className="h-6 w-6 text-muted-foreground" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="font-medium text-sm truncate">{post.product.name}</h4>
                {post.product.unavailable && (
                  <Badge variant="secondary" className="text-[10px] bg-amber-500/10 text-amber-600">Unavailable</Badge>
                )}
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-lg font-bold text-brand">K{post.product.price.toLocaleString()}</span>
                  {hasPromotionPricing && post.product.originalPrice && (
                    <span className="text-xs text-muted-foreground line-through">K{post.product.originalPrice.toLocaleString()}</span>
                  )}
                  {hasPromotionPricing && post.product.discount && (
                    <Badge variant="secondary" className="text-[10px] bg-rose-500/10 text-rose-400">
                      -{post.product.discount}%
                    </Badge>
                  )}
                </div>
                {ownsPost && hasPromotionPricing && (
                  <button
                    type="button"
                    onClick={handleEndPromotion}
                    disabled={endingPromotion}
                    className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium text-muted-foreground underline-offset-2 hover:text-destructive hover:underline disabled:opacity-60"
                  >
                    {endingPromotion && <Loader2 className="h-3 w-3 animate-spin" />}
                    End promotion
                  </button>
                )}
                {post.product.unavailable && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-1 h-7 text-[10px]"
                    onClick={handleNotifyAvailable}
                  >
                    Notify Me When Available
                  </Button>
                )}
              </div>
              {saveableProduct && currentUserRole !== "shop_owner" && (
                <button
                  type="button"
                  aria-pressed={saved}
                  aria-label={saved ? `Remove ${post.product.name} from saved items` : `Save ${post.product.name}`}
                  onClick={() => toggleSaved(saveableProduct)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-card/90 text-muted-foreground shadow-sm transition-colors hover:text-rose-500"
                >
                  <Heart className={cn("h-4 w-4", saved && "fill-rose-500 text-rose-500")} />
                </button>
              )}
            </div>
          </div>
        )}

        {post.images && post.images.length > 0 && (
          <div className="mt-3">
            {post.images.length === 1 && isVideoUrl(post.images[0]) ? (
              <div className="relative w-full overflow-hidden rounded-xl border border-border/50 bg-black">
                <video
                  ref={videoRef}
                  src={post.images[0]}
                  className="block w-full max-h-[62vh] object-contain"
                  controls
                  playsInline
                  preload="metadata"
                />
              </div>
            ) : (
              <MediaCollage
                items={post.images}
                alt="Post image"
                maxHeightVh={62}
                onSelect={(index) => {
                  setViewerMounted(true);
                  setViewerIndex(index);
                  setViewerOpen(true);
                }}
              />
            )}
          </div>
        )}
      </div>

      {/* Stats */}
      {(post.likes > 0 || post.commentsCount > 0 || post.shares > 0) && (
        <div className="px-4 py-1 border-t border-border">
          <div className="flex items-center gap-3 text-[11px] font-medium text-brand">
            {post.likes > 0 && (
              <button type="button" onClick={() => openPeople("likes")} className="flex items-center gap-1 hover:underline">
                <Heart className="h-3 w-3 text-brand" /> {post.likes}
              </button>
            )}
            {post.commentsCount > 0 && (
              <button type="button" onClick={openComments} className="hover:underline">
                {post.commentsCount} comments
              </button>
            )}
            {post.shares > 0 && (
              <button type="button" onClick={() => openPeople("shares")} className="hover:underline">
                {post.shares} shares
              </button>
            )}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="px-3 sm:px-4 py-1.5 border-t border-border">
        <div className="flex items-center justify-between">
          <Button
            variant="ghost"
            size="sm"
            className={cn(
              "h-7 text-[10px] sm:text-[11px] font-medium transition-all px-1.5 sm:px-2",
              isLiked
                ? "text-rose-500 hover:bg-rose-500/10 hover:text-rose-600"
                : "text-brand hover:bg-brand-soft hover:text-brand"
            )}
            onClick={handleLike}
          >
            <Heart
              className={cn(
                "h-3.5 w-3.5 mr-0.5 transition-transform",
                isLiked && "fill-current",
                likeAnimating && "animate-like-pop"
              )}
            />
            Like
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-[10px] sm:text-[11px] font-medium text-brand hover:bg-brand-soft hover:text-brand px-1.5 sm:px-2"
            onClick={openComments}
          >
            <MessageSquare className="h-3.5 w-3.5 mr-0.5" />
            Comment
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-[10px] sm:text-[11px] font-medium text-brand hover:bg-brand-soft hover:text-brand px-1.5 sm:px-2"
            onClick={() => onShare(post.id)}
          >
            <Share className="h-3.5 w-3.5 mr-0.5" />
            Share
          </Button>
                        {post.product && post.author?.role === "shop_owner" && post.author?.id !== currentUserId && currentUserRole !== "shop_owner" && !unavailable && (
            <Button
              size="sm"
              aria-label={`Add ${post.product.name} to cart`}
              className="h-7 text-[10px] sm:text-[11px] bg-primary text-primary-foreground hover:bg-primary/90 px-1.5 sm:px-2"
              onClick={handleAddToCart}
            >
              <ShoppingCart className="h-3.5 w-3.5 mr-0.5" />
              Add
            </Button>
          )}
        </div>
      </div>

      {contactMounted && (
        <ContactModal
          isOpen={showContactModal}
          onClose={() => setShowContactModal(false)}
          contact={{
            id: post.author?.id || "",
            name: post.author?.name || "Unknown",
            role: post.author?.role || "customer",
          }}
          onMessageClick={() => {
            setShowContactModal(false);
            onContactShop(post.author?.id || "");
          }}
        />
      )}

      {viewerMounted && post.images && post.images.length > 0 && (
        <ImageViewerModal
          isOpen={viewerOpen}
          onClose={() => setViewerOpen(false)}
          images={post.images}
          initialIndex={viewerIndex}
          alt="Post image"
        />
      )}

      {canModifyPost && (
        <EditPostDialog
          open={editOpen}
          onOpenChange={setEditOpen}
          post={post}
          onSaved={(updated) => onUpdate?.(post.id, updated)}
        />
      )}
    </Card>
  );
}

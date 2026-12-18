"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, Star } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatTimeAgo } from "@/lib/formatTime";

export interface ProductReviewEntry {
  id: string;
  customerId: string;
  customerName: string;
  customerAvatar?: string;
  rating: number;
  comment: string | null;
  createdAt: string;
}

interface ProductReviewsDialogProps {
  productId: string;
  productName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where reviewer names link to, e.g. /shop/profile or /customer/profile. */
  profileBase: string;
}

/**
 * Who rated a product, when, and what they wrote. Both customers and shop
 * owners open this from the rating on a product.
 */
export default function ProductReviewsDialog({
  productId,
  productName,
  open,
  onOpenChange,
  profileBase,
}: ProductReviewsDialogProps) {
  const [reviews, setReviews] = useState<ProductReviewEntry[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !productId) return;
    let active = true;
    const start = window.setTimeout(() => {
      if (active) setLoading(true);
    }, 0);
    fetch(`/api/reviews?productId=${productId}&limit=50`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (active && data) setReviews(Array.isArray(data.reviews) ? data.reviews : []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      window.clearTimeout(start);
    };
  }, [open, productId]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent overlayClassName="z-[80]" className="z-[80] max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Reviews for {productName}</DialogTitle>
          <DialogDescription>Tap a name to open that person&apos;s profile.</DialogDescription>
        </DialogHeader>
        {loading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-brand" />
          </div>
        ) : reviews.length === 0 ? (
          <p className="py-4 text-xs text-muted-foreground">No reviews on this product yet.</p>
        ) : (
          <ul className="space-y-3">
            {reviews.map((review) => (
              <li key={review.id} className="border-t border-border pt-3 first:border-t-0 first:pt-0">
                <div className="flex items-center gap-2">
                  <Link
                    href={`${profileBase}/${review.customerId}`}
                    className="truncate text-xs font-medium hover:text-brand hover:underline"
                  >
                    {review.customerName}
                  </Link>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                    {formatTimeAgo(review.createdAt)}
                  </span>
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
                {review.comment && (
                  <p className="mt-1 whitespace-pre-wrap break-words text-xs text-muted-foreground">{review.comment}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

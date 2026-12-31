"use client";

import { Star } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useKept } from "@/lib/pageMemory";
import { Avatar, ListRowSkeleton } from "@/components/pk";
import { formatDate } from "@/lib/format";

interface Review {
  id: string;
  customerName: string;
  customerAvatar?: string;
  productName?: string;
  /** The items the buyer rated; empty on a product's own list. */
  items?: { productId: string; name: string; rating: number }[];
  rating: number;
  comment: string | null;
  createdAt: string;
}

function Stars({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={`${value} out of 5`}>
      {Array.from({ length: 5 }, (_, i) => (
        <Star key={i} className={`h-3.5 w-3.5 ${i < value ? "fill-[var(--primary)] text-[var(--primary)]" : "text-line-strong"}`} aria-hidden />
      ))}
    </span>
  );
}

/**
 * A shop's or a product's reviews, newest first. Only customers who collected
 * an order can leave one, so an empty list says so.
 */
export function Reviews({
  shopId,
  productId,
  limit,
  compact,
  empty,
}: {
  shopId?: string;
  productId?: string;
  limit: number;
  compact?: boolean;
  /** What shows when there are none yet. */
  empty?: ReactNode;
}) {
  const [data, setData] = useKept<{ reviews: Review[]; total: number } | null>(`reviews:${shopId ?? ""}:${productId ?? ""}:${limit}`, null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ limit: String(limit) });
    if (shopId) query.set("shopId", shopId);
    if (productId) query.set("productId", productId);
    fetch(`/api/reviews?${query}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((d) => active && setData(d))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [shopId, productId, limit, setData]);

  if (failed && !data) return <p className="m-0 text-body-sm text-ink-muted">Reviews didn&rsquo;t load. Try again later.</p>;
  if (!data)
    return (
      <div aria-busy>
        <ListRowSkeleton />
        <ListRowSkeleton />
      </div>
    );
  if (data.reviews.length === 0) return <>{empty ?? <p className="m-0 text-body-sm text-ink-muted">No reviews yet. Reviews appear after a completed pickup.</p>}</>;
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
            {r.productName && !productId && <span className="text-caption text-ink-muted">Bought {r.productName}</span>}
            {(r.items ?? []).map((item) => (
              <span key={item.productId} className="flex flex-wrap items-center gap-x-2 text-caption text-ink-muted">
                {item.name}
                <Stars value={item.rating} />
              </span>
            ))}
            {r.comment && <p className="m-0 text-body-sm text-ink">{r.comment}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}

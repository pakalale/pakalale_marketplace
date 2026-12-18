import Image from "next/image";
import { cdnFixed } from "@/lib/cdnImage";
import { BadgeCheck, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatMoney, initials } from "@/lib/format";

/* ---------------------------------------------------------------- Avatar */

export type AvatarSize = "sm" | "md" | "lg" | "xl";
const AVATAR_PX: Record<AvatarSize, number> = { sm: 24, md: 32, lg: 40, xl: 64 };

interface AvatarProps {
  name: string;
  src?: string | null;
  /** Shops are rounded squares; people are circles. */
  kind?: "person" | "shop";
  size?: AvatarSize;
  /** brand-soft with ink-brand initials, for quieter lists. */
  soft?: boolean;
  className?: string;
}

export function Avatar({ name, src, kind = "person", size = "lg", soft, className }: AvatarProps) {
  const px = AVATAR_PX[size];
  return (
    <span
      className={cn(
        "pk-avatar",
        kind === "shop" && "pk-avatar-shop",
        size !== "lg" && `pk-avatar-${size}`,
        soft && !src && "pk-avatar-soft",
        className
      )}
    >
      {src ? <Image {...cdnFixed(src, px)} alt="" width={px} height={px} /> : <span aria-hidden>{initials(name) || "?"}</span>}
      <span className="sr-only">{name}</span>
    </span>
  );
}

/** The green tick shown next to a verified shop's name. */
export function VerifiedTick({ className }: { className?: string }) {
  return (
    <span className="inline-flex" title="Verified shop">
      <BadgeCheck className={cn("pk-verified", className)} aria-hidden />
      <span className="sr-only">Verified</span>
    </span>
  );
}

/* ---------------------------------------------------------------- Price and rating */

interface PriceProps {
  amount: number | string;
  /** The old price, struck through, when on sale. */
  was?: number | string | null;
  large?: boolean;
  className?: string;
}

/** K12,499 in tabular figures; never wraps, never red. */
export function Price({ amount, was, large, className }: PriceProps) {
  const wasNum = was === null || was === undefined ? null : Number(was);
  const onSale = wasNum !== null && wasNum > Number(amount);
  return (
    <span className={cn("pk-price-row", className)}>
      <span className={cn("pk-price", large && "pk-price-lg")}>{formatMoney(amount)}</span>
      {onSale && (
        <span className="pk-price-was">
          <span className="sr-only">was </span>
          {formatMoney(wasNum)}
        </span>
      )}
    </span>
  );
}

/** "−20%" for a sale pill, rounded to a whole percent. */
export function discountLabel(price: number, was: number): string | null {
  if (!(was > price) || was <= 0) return null;
  return `−${Math.round(((was - price) / was) * 100)}%`;
}

interface RatingProps {
  /** 0–5. */
  score?: number | null;
  count?: number | null;
  className?: string;
}

/** A yellow star, the score to one decimal, and the count. Under 1 review: "No reviews yet". */
export function Rating({ score, count, className }: RatingProps) {
  if (!count || count < 1 || !score) {
    return <span className={cn("pk-rating", className)}>No reviews yet</span>;
  }
  return (
    <span className={cn("pk-rating", className)}>
      <Star className="pk-star" aria-hidden />
      <b>{score.toFixed(1)}</b>
      <span>({count})</span>
      <span className="sr-only">
        rated {score.toFixed(1)} out of 5 from {count} {count === 1 ? "review" : "reviews"}
      </span>
    </span>
  );
}

/** A meta line ("SUPPERTECH · Town Center · 2h"): the dots come from the CSS. */
export function Meta({ items, className }: { items: (string | null | undefined | false)[]; className?: string }) {
  const parts = items.filter(Boolean) as string[];
  return (
    <span className={cn("pk-meta", className)}>
      {parts.map((p, i) => (
        <span key={`${p}-${i}`}>{p}</span>
      ))}
    </span>
  );
}

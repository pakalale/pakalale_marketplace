import Image from "next/image";
import { cdnFixed } from "@/lib/cdnImage";
import { Star } from "lucide-react";
import { VerifiedBadge } from "@/components/icons/verified-badge";
import { cn } from "@/lib/utils";
import { formatMoney, initials } from "@/lib/format";

/* ---------------------------------------------------------------- Avatar */

export type AvatarSize = "sm" | "md" | "lg" | "xl";
const AVATAR_PX: Record<AvatarSize, number> = { sm: 24, md: 32, lg: 40, xl: 64 };

/** Saturated fills that carry white initials, from the home redesign. */
const AVATAR_COLOURS = ["#7c3aed", "#4f46e5", "#0e7490", "#2563eb", "#047857", "#be185d", "#b45309"];

/** The same name always gets the same colour, on every page. */
export function colourFor(name: string): string {
  let hash = 0;
  for (const ch of name.trim().toLowerCase()) hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
  return AVATAR_COLOURS[hash % AVATAR_COLOURS.length];
}

interface AvatarProps {
  name: string;
  src?: string | null;
  /** Shops are rounded squares; people are circles. */
  kind?: "person" | "shop";
  size?: AvatarSize;
  /** brand-soft with ink-brand initials, for quieter lists. */
  soft?: boolean;
  /** The adjacent text already names this avatar. */
  "aria-hidden"?: boolean;
  className?: string;
}

export function Avatar({ name, src, kind = "person", size = "lg", soft, className, "aria-hidden": ariaHidden }: AvatarProps) {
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
      aria-hidden={ariaHidden}
      style={src || soft ? undefined : { background: colourFor(name), color: "#ffffff" }}
    >
      {src ? <Image {...cdnFixed(src, px)} alt="" width={px} height={px} /> : <span aria-hidden>{initials(name) || "?"}</span>}
      <span className="sr-only">{name}</span>
    </span>
  );
}

/** The blue tick shown next to a verified shop's name. */
export function VerifiedTick({ className, showLabel = false }: { className?: string; showLabel?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1" title="Verified shop">
      <VerifiedBadge className={cn("pk-verified-badge", className)} />
      {showLabel && <span className="text-body-sm font-medium text-ink-brand">Verified</span>}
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

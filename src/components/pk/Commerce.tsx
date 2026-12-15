"use client";

import Image from "next/image";
import Link from "next/link";
import { Heart, Plus, Store, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { formatEndsAt, formatMoney, plural } from "@/lib/format";
import { MarketStall } from "@/components/icons/MarketStall";
import { Button, IconButton } from "./Button";
import { QuantityStepper } from "./Choice";
import { Avatar, Meta, Price, Rating, VerifiedTick, discountLabel } from "./Identity";
import { StatusPill, StockLabel } from "./StatusPill";

/* ---------------------------------------------------------------- Picture */

interface PictureProps {
  src?: string | null;
  alt: string;
  /** 1 (square, the default), 4/5, 4/3 or 3/1. */
  ratio?: "1" | "45" | "43" | "31";
  className?: string;
  sizes?: string;
  priority?: boolean;
}

/** A photo in its final box: fill-muted while it loads or when there is none, so nothing jumps. */
export function Picture({ src, alt, ratio = "1", className, sizes = "(min-width: 1024px) 25vw, 50vw", priority }: PictureProps) {
  return (
    <div className={cn("pk-pic", `pk-r${ratio}`, className)}>
      {src ? (
        <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className="object-cover" />
      ) : (
        <Store aria-hidden />
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Product card */

export interface ProductCardData {
  id: string;
  name: string;
  price: number;
  /** The normal price when on promotion. */
  wasPrice?: number | null;
  stock: number;
  /** Services have no stock count. */
  isService?: boolean;
  photo?: string | null;
  rating?: number | null;
  reviewCount?: number | null;
  shopName: string;
  marketName?: string | null;
  href: string;
  /** Promotions: when the price goes back. */
  endsAt?: string | Date | null;
}

interface ProductCardProps {
  product: ProductCardData;
  saved?: boolean;
  onSave?: () => void;
  /** Adds one, or opens the size sheet when the product needs a choice. */
  onAdd?: () => void;
  /** Opens the product in place (a quick view) instead of following `href`. */
  onOpen?: () => void;
  layout?: "grid" | "row";
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Photo, shop and market, name (2 lines), price, stock and rating, quick-add.
 * The whole card opens the product; the heart and "+" are separate targets.
 */
const STRETCH =
  "after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-lg focus-visible:after:outline-2 focus-visible:after:outline-focus";

export function ProductCard({ product: p, saved, onSave, onAdd, onOpen, layout = "grid", className, style }: ProductCardProps) {
  const soldOut = !p.isService && p.stock <= 0;
  const sale = p.wasPrice ? discountLabel(p.price, p.wasPrice) : null;
  return (
    <div className={cn("pk-product group", layout === "row" && "pk-product-row", soldOut && "pk-product-out", className)} style={style}>
      <div className="pk-product-media">
        <Picture src={p.photo} alt={p.name} className={layout === "row" ? "" : "w-full"} sizes={layout === "row" ? "88px" : undefined} />
        {sale && layout === "grid" && (
          <div className="pk-product-tags">
            <StatusPill tone="sale">{sale}</StatusPill>
          </div>
        )}
        {onSave && (
          <IconButton
            icon={Heart}
            variant="float"
            label={saved ? `Remove ${p.name} from saved` : `Save ${p.name}`}
            pressed={saved}
            onClick={onSave}
            className="pk-product-save z-[1]"
          />
        )}
      </div>
      <div className="pk-product-body">
        <Meta items={[p.shopName, p.marketName]} />
        <h3 className="pk-product-name">
          {/* The link's tap area covers the whole card. */}
          {onOpen ? (
            <button type="button" onClick={onOpen} className={cn(STRETCH, "text-left")}>
              {p.name}
            </button>
          ) : (
            <Link href={p.href} className={STRETCH}>
              {p.name}
            </Link>
          )}
        </h3>
        <div className="pk-product-foot">
          <div className="flex min-w-0 flex-col gap-1">
            <Price amount={p.price} was={p.wasPrice} />
            <div className="pk-product-sub">
              {/* Deals say when the price goes back; sold out still wins. */}
              {p.endsAt && (p.isService || p.stock > 0) ? (
                <span className="pk-stock pk-stock-in">{formatEndsAt(p.endsAt)}</span>
              ) : (
                !p.isService && <StockLabel stock={p.stock} />
              )}
              {p.reviewCount ? <Rating score={p.rating} count={p.reviewCount} /> : null}
            </div>
          </div>
          {onAdd && (
            <IconButton
              icon={Plus}
              variant="primary"
              size="sm"
              label={`Add ${p.name} to cart`}
              onClick={onAdd}
              disabled={soldOut}
              className="relative z-[1]"
            />
          )}
        </div>
      </div>
    </div>
  );
}

/** Product grid: 2 per row on phones, 3 from 600px, 4 from 1024px. */
export function ProductGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("pk-grid pk-stagger", className)}>{children}</div>;
}

/* ---------------------------------------------------------------- Shop card */

export interface ShopCardData {
  name: string;
  logo?: string | null;
  verified?: boolean;
  marketName?: string | null;
  rating?: number | null;
  reviewCount?: number | null;
  productCount: number;
  thumbs?: { src?: string | null; alt: string }[];
  href: string;
}

interface ShopCardProps {
  shop: ShopCardData;
  following?: boolean;
  onFollow?: () => void;
  className?: string;
}

/** A shop in a list. Opens the storefront; Follow is a separate target. */
export function ShopCard({ shop: s, following, onFollow, className }: ShopCardProps) {
  return (
    <div className={cn("pk-shop relative", className)}>
      <div className="pk-shop-head">
        <Avatar name={s.name} src={s.logo} kind="shop" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <Link
            href={s.href}
            className="pk-post-name after:absolute after:inset-0 after:rounded-[var(--radius-lg)] after:content-['']"
          >
            <span className="truncate">{s.name}</span>
            {s.verified && <VerifiedTick />}
          </Link>
          <span className="pk-meta">
            {s.marketName && <span>{s.marketName}</span>}
            {s.reviewCount && s.reviewCount > 0 ? <Rating score={s.rating} count={s.reviewCount} /> : <span>New shop</span>}
            <span>{plural(s.productCount, "product")}</span>
          </span>
        </div>
        {onFollow && (
          <Button size="sm" variant={following ? "secondary" : "brand"} onClick={onFollow} className="relative z-[1]" aria-pressed={following}>
            {following ? "Following" : "Follow"}
          </Button>
        )}
      </div>
      {s.thumbs && s.thumbs.length > 0 ? (
        <div className="pk-shop-thumbs">
          {s.thumbs.slice(0, 3).map((t, i) => (
            <Picture key={i} src={t.src} alt={t.alt} sizes="120px" />
          ))}
        </div>
      ) : s.productCount === 0 ? (
        <p className="m-0 text-body-sm text-ink-muted">No products yet</p>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------- Market card */

export interface MarketCardData {
  name: string;
  photo?: string | null;
  shopCount: number;
  productCount: number;
  openNow?: boolean;
  href: string;
}

/** A market in the Markets list. Markets with no shops use the dashed version and sort last. */
export function MarketCard({ market: m, isShopOwner, className }: { market: MarketCardData; isShopOwner?: boolean; className?: string }) {
  const empty = m.shopCount === 0;
  return (
    <Link href={m.href} className={cn("pk-market", empty && "pk-market-empty", className)}>
      {m.photo ? (
        <Picture src={m.photo} alt="" sizes="64px" />
      ) : (
        <div className="pk-pic pk-r1">
          <MarketStall aria-hidden />
        </div>
      )}
      <div className="pk-market-main">
        <span className="pk-post-name">{m.name}</span>
        {empty ? (
          <span className="pk-meta">
            <span>{isShopOwner ? "No shops yet · Sell here" : "No shops yet"}</span>
          </span>
        ) : (
          <Meta items={[plural(m.shopCount, "shop"), plural(m.productCount, "product"), m.openNow ? "Open now" : null]} />
        )}
      </div>
    </Link>
  );
}

/* ---------------------------------------------------------------- Cart line */

export interface CartLineData {
  id: string;
  name: string;
  photo?: string | null;
  price: number;
  quantity: number;
  stock: number;
  href?: string;
}

interface CartLineProps {
  line: CartLineData;
  onQuantity: (quantity: number) => void;
  /** Removes at once; the caller shows a toast with Undo. */
  onRemove: () => void;
  /** A warning from the stock and price re-check. */
  issue?: ReactNode;
}

/** One product in the cart. Lines are grouped under their shop (CartShopHeader). */
export function CartLine({ line, onQuantity, onRemove, issue }: CartLineProps) {
  const total = line.price * line.quantity;
  return (
    <div className="pk-cartline">
      <Picture src={line.photo} alt={line.name} sizes="72px" />
      <div className="pk-cartline-main">
        <div className="flex items-start justify-between gap-2">
          {line.href ? (
            <Link href={line.href} className="pk-strip-name">
              {line.name}
            </Link>
          ) : (
            <span className="pk-strip-name">{line.name}</span>
          )}
          <span className="pk-price">{formatMoney(total)}</span>
        </div>
        {line.quantity > 1 && <span className="text-caption text-ink-muted">{formatMoney(line.price)} each</span>}
        {line.stock > 0 && line.stock <= 5 && <StockLabel stock={line.stock} />}
        {issue && <span className="text-caption font-medium text-warning" role="status">{issue}</span>}
        <div className="pk-cartline-row">
          <QuantityStepper value={line.quantity} onChange={onQuantity} max={line.stock} label={`Quantity of ${line.name}`} />
          <IconButton icon={Trash2} label={`Remove ${line.name}`} onClick={onRemove} />
        </div>
      </div>
    </div>
  );
}

/** The shop and market above a shop's lines: each shop is a separate pickup. */
export function CartShopHeader({ shopName, marketName, logo }: { shopName: string; marketName?: string | null; logo?: string | null }) {
  return (
    <div className="flex items-center gap-2 pt-3">
      <Avatar name={shopName} src={logo} kind="shop" size="sm" />
      <span className="text-label">{shopName}</span>
      {marketName && <span className="text-caption text-ink-muted">· {marketName}</span>}
    </div>
  );
}

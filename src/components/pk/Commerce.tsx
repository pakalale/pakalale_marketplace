"use client";

import Image from "next/image";
import { cdnCropLoader, cdnLoader, cdnUrl } from "@/lib/cdnImage";
import { photoLook, type Photo } from "@/lib/photoShape";
import { isProductVideo } from "@/lib/product";
import Link from "next/link";
import { ChevronRight, Play, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { formatEndsAt, formatMoney, plural } from "@/lib/format";
import { Icons } from "@/components/icons";
import { Button, IconButton } from "./Button";
import { Countdown } from "./Countdown";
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
  /** Fills the box it sits in, instead of setting its own shape. */
  fill?: boolean;
  /** "4:5": Cloudinary crops to this around the product. Leave out to keep the photo's own shape. */
  crop?: string;
  /** The photo's main colour, shown until it loads. */
  colour?: string | null;
  /**
   * The seller asked not to crop: the whole photo, fitted, on a blurred copy
   * of itself so the box still looks full.
   */
  whole?: boolean;
  /** Data saver: no screen downloads a wider photo than this. */
  maxWidth?: number;
  /**
   * Where the covering photo sits, 0 to 1 across and down (`object-position`):
   * from the seller's tap, placed by `focusPosition` so the product is centred.
   */
  focus?: [number, number];
  /** A cut-out (see-through pixels): fitted on a light tile, so it isn't muddy on navy. */
  clear?: boolean;
}

/** A photo in its final box: fill-muted while it loads or when there is none, so nothing jumps. */
export function Picture({ src, alt, ratio = "1", className, sizes = "(min-width: 1024px) 25vw, 50vw", priority, fill, crop, colour, whole, maxWidth, focus, clear }: PictureProps) {
  const [failed, setFailed] = useState<string | null>(null);
  const loaded = src && failed !== src;
  return (
    <div className={cn("pk-pic", fill ? "pk-pic-fill" : `pk-r${ratio}`, loaded && clear && "pk-pic-clear", className)} style={loaded && colour && !clear ? { background: colour } : undefined}>
      {src && isProductVideo(src) ? (
        // Posts and products can carry a video. The image optimizer can't read
        // one, so its first frame is the thumbnail and the viewer plays it.
        <>
          <video src={`${src}#t=0.1`} muted playsInline preload="metadata" aria-label={alt} className="absolute inset-0 h-full w-full object-cover" />
          <span className="pk-pic-play" aria-hidden>
            <Play />
          </span>
        </>
      ) : loaded ? (
        clear ? (
          <Image src={src} loader={cdnLoader(src, maxWidth)} alt={alt} fill sizes={sizes} priority={priority} className="pk-pic-whole" onError={() => setFailed(src)} />
        ) : focus && !whole ? (
          // The whole photo at screen width, cropped in the page around the seller's point
          // (Cloudinary's own crop would choose its own subject).
          <Image
            src={src}
            loader={cdnLoader(src, maxWidth)}
            alt={alt}
            fill
            sizes={sizes}
            priority={priority}
            className="object-cover"
            style={{ objectPosition: `${Math.round(focus[0] * 100)}% ${Math.round(focus[1] * 100)}%` }}
            onError={() => setFailed(src)}
          />
        ) : whole ? (
          <>
            {/* 64px is plenty under a blur, and costs almost nothing. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cdnUrl(src, 64)} alt="" aria-hidden className="pk-pic-backdrop" />
            <Image src={src} loader={cdnLoader(src, maxWidth)} alt={alt} fill sizes={sizes} priority={priority} className="pk-pic-whole" onError={() => setFailed(src)} />
          </>
        ) : (
          <Image src={src} loader={crop ? cdnCropLoader(src, crop, maxWidth) : cdnLoader(src, maxWidth)} alt={alt} fill sizes={sizes} priority={priority} className="object-cover" onError={() => setFailed(src)} />
        )
      ) : src ? (
        // The photo didn't load: the box stays, with the photo icon.
        <Icons.photos role="img" aria-label={alt} />
      ) : (
        <Icons.shop aria-hidden />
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
  /** A real service (a haircut): buyers book it. */
  bookable?: boolean;
  photo?: string | null;
  rating?: number | null;
  reviewCount?: number | null;
  shopName: string;
  marketName?: string | null;
  href: string;
  /** Promotions: when the price goes back. */
  endsAt?: string | Date | null;
  /** What is known about the photo: the seller's focus point, a cut-out, its colour. */
  photoInfo?: Photo | null;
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
        <Picture src={p.photo} alt={p.name} className={layout === "row" ? "" : "w-full"} sizes={layout === "row" ? "88px" : undefined} {...photoLook(p.photoInfo, "1:1")} />
        {sale && layout === "grid" && (
          <div className="pk-product-tags">
            <StatusPill tone="sale">{sale}</StatusPill>
          </div>
        )}
        {onSave && (
          <IconButton
            icon={Icons.saveProduct}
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
                <span className="pk-stock pk-stock-in"><Countdown endsAt={p.endsAt} /></span>
              ) : (
                !p.isService && <StockLabel stock={p.stock} />
              )}
              {p.reviewCount ? <Rating score={p.rating} count={p.reviewCount} /> : null}
            </div>
          </div>
          {onAdd && (
            <IconButton
              icon={Icons.add}
              variant="primary"
              size="sm"
              label={p.bookable ? `Book ${p.name}` : `Add ${p.name} to cart`}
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
  /** Replaces the market · rating · products line, e.g. "Electronics · 8 products". */
  meta?: (string | null | undefined | false)[];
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
          {s.meta ? (
            <Meta items={s.meta} />
          ) : (
            <span className="pk-meta">
              {s.marketName && <span>{s.marketName}</span>}
              {s.reviewCount && s.reviewCount > 0 ? <Rating score={s.rating} count={s.reviewCount} /> : <span>New shop</span>}
              <span>{plural(s.productCount, "product")}</span>
            </span>
          )}
        </div>
        {onFollow && (
          // In a list of shops Follow is an outline button; the storefront's own Follow is the solid one.
          <Button size="sm" variant="secondary" onClick={onFollow} className="relative z-[1]" aria-pressed={following}>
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
      ) : s.productCount === 0 && !s.meta ? (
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
  /** "Open now", "Closes 18:00", "Closed now". */
  status?: { label: string; tone: "success" | "warning" | "muted" | string } | null;
  href: string;
  uniqueVisitors?: number;
  onlineVisitors?: number;
}

const STATUS_TONE: Record<string, string> = { success: "text-success", warning: "text-warning", muted: "text-ink-muted" };

interface MarketCardProps {
  market: MarketCardData;
  /** "tile": a big photo card (desktop Markets grid); "row": the list row with a chevron. */
  variant?: "row" | "tile";
  /** For a market with no shops: "Sell here", shown where the chevron would be. */
  action?: ReactNode;
  className?: string;
}

/**
 * A market in the Markets list. A market with no shops yet is a dashed card
 * that doesn't open (there's nothing in it to see); it may carry "Sell here".
 */
export function MarketCard({ market: m, variant = "row", action, className }: MarketCardProps) {
  const empty = m.shopCount === 0;
  const meta = empty ? (
    <span className="pk-meta">
      <span>No shops yet</span>
    </span>
  ) : (
    <span className="pk-meta">
      <span>{plural(m.shopCount, "shop")}</span>
      {/* A phone row has room for three facts; whether it is open matters more than the product count. */}
      <span className={variant === "row" ? "max-sm:hidden" : undefined}>{plural(m.productCount, "product")}</span>
      {m.uniqueVisitors ? <span>{plural(m.uniqueVisitors, "visitor")}</span> : null}
      {m.onlineVisitors ? <span>{plural(m.onlineVisitors, "online", "online")}</span> : null}
      {m.status && <span className={cn("flex-none", STATUS_TONE[m.status.tone] ?? "text-ink-muted")}>{m.status.label}</span>}
    </span>
  );
  const picture = m.photo ? (
    <Picture src={m.photo} alt="" sizes={variant === "tile" ? "(min-width: 1024px) 33vw, 100vw" : "64px"} />
  ) : (
    // No photo yet: a market stall for an empty market, a picture placeholder otherwise (as the design).
    <div className="pk-pic pk-r1">{empty ? <Icons.markets aria-hidden /> : <Icons.photos aria-hidden />}</div>
  );

  if (empty) {
    return (
      <div className={cn("pk-market pk-market-empty", className)}>
        {picture}
        <div className="pk-market-main">
          <span className="pk-post-name">{m.name}</span>
          {meta}
        </div>
        {action}
      </div>
    );
  }
  if (variant === "tile") {
    return (
      <Link href={m.href} className={cn("pk-market-tile", className)}>
        {picture}
        <div className="pk-market-main p-4">
          <span className="pk-post-name">{m.name}</span>
          {meta}
        </div>
      </Link>
    );
  }
  return (
    <Link href={m.href} className={cn("pk-market", className)}>
      {picture}
      <div className="pk-market-main">
        <span className="pk-post-name">{m.name}</span>
        {meta}
      </div>
      <ChevronRight className="pk-ico flex-none text-ink-muted" aria-hidden />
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

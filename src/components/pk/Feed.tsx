"use client";

import Link from "next/link";
import { useState, type ElementType, type ReactNode } from "react";
import { Icons } from "@/components/icons";
import { cn } from "@/lib/utils";
import { formatDate, formatNumber, formatPosted, plural } from "@/lib/format";
import type { Photo } from "@/lib/photoShape";
import { Button, IconButton } from "./Button";
import { Picture } from "./Commerce";
import { Avatar, Meta, Price, VerifiedTick } from "./Identity";
import { PostMedia } from "./PostMedia";
import { Countdown } from "./Countdown";
import { StatusPill, StockLabel, type PillTone } from "./StatusPill";

/** The design's five post types. */
export type PostKind = "new_arrival" | "promo" | "featured" | "looking_for" | "post";

const KIND: Record<PostKind, { label: string; tone: PillTone; icon?: ElementType } | null> = {
  new_arrival: { label: "New arrival", tone: "brand", icon: Icons.newArrival },
  promo: { label: "Promo", tone: "promo", icon: Icons.promo },
  featured: { label: "Featured", tone: "brand", icon: Icons.featured },
  looking_for: { label: "Looking for", tone: "brand", icon: Icons.search },
  post: null,
};

export interface FeedPostData {
  id: string;
  kind: PostKind;
  /** `you`: the reader wrote it (their own shop's post). */
  author: { name: string; avatar?: string | null; isShop: boolean; verified?: boolean; href?: string; you?: boolean };
  marketName?: string | null;
  createdAt: string | Date;
  text: string;
  photos?: Photo[];
  product?: {
    name: string;
    price: number;
    wasPrice?: number | null;
    stock: number;
    isService?: boolean;
    /** A real service (a haircut): the button says Book. */
    bookable?: boolean;
    photo?: string | null;
    href: string;
    /** Promos: when the price goes back. */
    endsAt?: string | Date | null;
    /** The promotion this post announced is over; the price shown is today's. */
    promoEndedAt?: string | Date | null;
  } | null;
  likes: number;
  comments: number;
  href: string;
  /** Replaces "2 replies" on the right of the counts: "3 shop replies". */
  countLabel?: string | null;
  /** The comment button's word, when the kind's default doesn't fit. */
  commentLabel?: string;
  /** The owner's own post: how far it went. Replaces the likes and comments line. */
  reach?: { seenBy: number; orders: number | null } | null;
}

interface FeedPostProps {
  post: FeedPostData;
  liked?: boolean;
  saved?: boolean;
  /** Logged out, these open the sign-in sheet and come back to the same post. */
  onLike?: () => void;
  onComment?: () => void;
  onShare?: () => void;
  onSave?: () => void;
  onAdd?: () => void;
  /** The "…" button; usually a Menu trigger. */
  menu?: ReactNode;
  /** The post page: the whole text, never cut to 3 lines. */
  detail?: boolean;
  /** "12 likes" opens who liked it. */
  likesHref?: string;
  /** Tapping a photo opens every photo full screen. */
  onPhoto?: (index: number) => void;
  /** Tapping a photo goes here instead (a product post: its product page). */
  photoHref?: string;
  /** The first post on screen: its photo loads right away. */
  priority?: boolean;
  /** Takes the Add button's place in the product bar (the owner's Restock). */
  productAction?: ReactNode;
  className?: string;
}

/**
 * Header, the author's own words (3 lines, then "more"), photos with the product
 * bar attached under them (a strip with its own photo when the post has none),
 * so people can buy without opening the post, then counts and actions.
 */
export function FeedPost({ post: p, liked, saved, onLike, onComment, onShare, onSave, onAdd, menu, detail, likesHref, onPhoto, photoHref, priority, productAction, className }: FeedPostProps) {
  const [expanded, setExpanded] = useState(false);
  // Set by the tap, so posts already liked when the feed loads stay still.
  const [popped, setPopped] = useState(false);
  const kind = KIND[p.kind];
  const long = !detail && p.text.length > 180;
  const photos = p.photos ?? [];
  const soldOut = Boolean(p.product && !p.product.isService && p.product.stock <= 0);
  const ending = p.kind === "promo" ? p.product?.endsAt : null;
  const isPromoEnded = Boolean(ending && new Date(ending).getTime() < Date.now());
  const endedAt = p.product?.promoEndedAt ?? (isPromoEnded ? ending : null);
  const originalPrice = p.product?.wasPrice ?? p.product?.price;
  const displayPrice = isPromoEnded
    ? { price: originalPrice, wasPrice: undefined }
    : p.product;

  return (
    <article className={cn("pk-post", className)}>
      <header className="pk-post-head">
        <Avatar name={p.author.name} src={p.author.avatar} kind={p.author.isShop ? "shop" : "person"} />
        <div className="pk-post-who">
          <div className="pk-post-name">
            {p.author.href ? (
              <Link href={p.author.href} className="truncate hover:underline">
                {p.author.name}
              </Link>
            ) : (
              <span className="truncate">{p.author.name}</span>
            )}
            {p.author.verified && <VerifiedTick />}
            {p.author.you && <span className="pk-post-you">· You</span>}
          </div>
          {/* No "Shop", so the market and date fit on phones: a shop's logo is square and its name opens the shop. "Looking for" already says it's a buyer. */}
          <Meta items={[p.author.isShop || p.kind === "looking_for" ? null : "Customer", p.marketName, formatPosted(p.createdAt)]} />
        </div>
        {kind && (
          <StatusPill tone={kind.tone} icon={p.kind === "promo" ? undefined : kind.icon}>
            {p.kind === "promo" && <img src="/promo.gif" alt="" className="pk-ico-sm" aria-hidden />}
            {kind.label}
          </StatusPill>
        )}
        {menu}
      </header>

      {p.text && (
        <p className={cn("pk-post-text whitespace-pre-line", !expanded && long && "line-clamp-3")}>
          {p.text}
        </p>
      )}
      {long && !expanded && (
        <button type="button" className="pk-more -mt-2 mb-2 px-4 text-body-sm font-medium text-ink-muted" onClick={() => setExpanded(true)}>
          more
        </button>
      )}

      <PostMedia photos={photos} alt={p.product?.name ?? `Photo from ${p.author.name}`} onPhoto={onPhoto} href={photoHref} priority={priority} />

      {p.product && (
        <div className={photos.length > 0 ? "pk-bar" : "pk-strip"}>
          {photos.length === 0 && <Picture src={p.product.photo} alt="" crop="1:1" sizes="56px" />}
          <div className="pk-strip-main">
            <Link href={p.product.href} className="pk-strip-name hover:underline">
              {p.product.name}
            </Link>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <Price amount={(displayPrice?.price ?? p.product.price)} was={displayPrice?.wasPrice} />
              {endedAt ? (
                <span className="pk-ends whitespace-normal!">
                  <Icons.time aria-hidden />
                  Promotion ended {formatDate(endedAt)}
                </span>
              ) : ending && !soldOut ? (
                <span className="pk-ends">
                  <Icons.time aria-hidden />
                  <Countdown endsAt={ending} />
                </span>
              ) : (
                !p.product.isService && <StockLabel stock={p.product.stock ?? 0} />
              )}
            </div>
          </div>
          {productAction ?? (onAdd && (
            <Button variant="primary" icon={p.product.bookable ? Icons.time : Icons.add} onClick={onAdd} disabled={soldOut} aria-label={p.product.bookable ? `Book ${p.product.name}` : `Add ${p.product.name} to cart`}>
              {p.product.bookable ? "Book" : "Add"}
            </Button>
          ))}
        </div>
      )}

      {p.reach ? (
        <dl className="pk-reach">
          <div>
            <dd>{formatNumber(p.reach.seenBy)}</dd>
            <dt>reached</dt>
          </div>
          <div>
            <dd>{formatNumber(p.likes)}</dd>
            <dt>{p.likes === 1 ? "like" : "likes"}</dt>
          </div>
          {p.reach.orders !== null && (
            <div>
              <dd className="text-ink-brand">{formatNumber(p.reach.orders)}</dd>
              <dt>{p.reach.orders === 1 ? "order" : "orders"}</dt>
            </div>
          )}
        </dl>
      ) : (p.likes > 0 || p.comments > 0 || p.countLabel) && (
        <div className="pk-post-stats">
          {p.likes > 0 && likesHref ? (
            <Link href={likesHref} className="hover:underline">
              {plural(p.likes, "like")}
            </Link>
          ) : (
            <span>{p.likes > 0 ? plural(p.likes, "like") : ""}</span>
          )}
          {p.comments > 0 ? (
            <Link href={`${p.href}#comments`} className="hover:underline">
              {p.countLabel ? p.countLabel : plural(p.comments, p.kind === "looking_for" ? "reply" : "comment", p.kind === "looking_for" ? "replies" : "comments")}
            </Link>
          ) : (
            <span>{p.countLabel ?? ""}</span>
          )}
        </div>
      )}

      <div className="pk-post-actions">
        <button type="button" className="pk-act" aria-pressed={Boolean(liked)} onClick={() => {
            setPopped(!liked);
            onLike?.();
          }}>
          <span key={String(popped)} className="pk-like-icon" data-pop={popped && liked ? "" : undefined}>
            <Icons.likePost className="pk-ico" aria-hidden />
          </span>
          Like
        </button>
        <button type="button" className="pk-act" onClick={onComment}>
          <Icons.comment className="pk-ico" aria-hidden />
          {p.commentLabel ?? (p.kind === "looking_for" ? "Reply" : "Comment")}
        </button>
        <button type="button" className="pk-act" onClick={onShare}>
          <Icons.share className="pk-ico" aria-hidden />
          Share
        </button>
        <button
          type="button"
          className="pk-act pk-act-end"
          aria-pressed={Boolean(saved)}
          aria-label={saved ? "Remove from saved posts" : "Save post"}
          onClick={onSave}
        >
          <Icons.savePost className="pk-ico" aria-hidden />
        </button>
      </div>
    </article>
  );
}

/** The feed: posts edge to edge on phones with a thin dark band between, cards from 600px. */
export function FeedList({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("pk-feed pk-stagger", className)}>{children}</div>;
}

interface ComposerProps {
  name: string;
  avatar?: string | null;
  isShop?: boolean;
  /** "What's new in your shop?" or "What are you looking for?" */
  prompt: string;
  onOpen: () => void;
  /** Quick type chips under the prompt (shops: New arrival, Promotion…). */
  types?: ReactNode;
}

/** The box at the top of the feed that opens the post form. */
export function Composer({ name, avatar, isShop, prompt, onOpen, types }: ComposerProps) {
  return (
    <div className="pk-composer">
      <div className="pk-composer-row">
        <Avatar name={name} src={avatar} kind={isShop ? "shop" : "person"} size="md" />
        <button type="button" className="pk-composer-input" onClick={onOpen}>
          {prompt}
        </button>
      </div>
      {types && <div className="pk-composer-types">{types}</div>}
    </div>
  );
}

"use client";

import Link from "next/link";
import { useState, type ElementType, type ReactNode } from "react";
import { Icons } from "@/components/icons";
import { cn } from "@/lib/utils";
import { formatEndsAt, formatRelative, plural } from "@/lib/format";
import { Button, IconButton } from "./Button";
import { Picture } from "./Commerce";
import { Avatar, Meta, Price, VerifiedTick } from "./Identity";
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
  author: { name: string; avatar?: string | null; isShop: boolean; verified?: boolean; href?: string };
  marketName?: string | null;
  createdAt: string | Date;
  text: string;
  photos?: string[];
  product?: {
    name: string;
    price: number;
    wasPrice?: number | null;
    stock: number;
    isService?: boolean;
    photo?: string | null;
    href: string;
    /** Promos: when the price goes back. */
    endsAt?: string | Date | null;
  } | null;
  likes: number;
  comments: number;
  href: string;
  /** Replaces "2 replies" on the right of the counts: "3 shop replies". */
  countLabel?: string | null;
  /** The comment button's word, when the kind's default doesn't fit. */
  commentLabel?: string;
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
  /** The post page: tapping a photo opens every photo full screen. */
  onPhoto?: (index: number) => void;
  className?: string;
}

/**
 * Header, the author's own words (3 lines, then "more"), square photos, the
 * product strip (so people can buy without opening the post), counts, actions.
 */
export function FeedPost({ post: p, liked, saved, onLike, onComment, onShare, onSave, onAdd, menu, detail, likesHref, onPhoto, className }: FeedPostProps) {
  const [expanded, setExpanded] = useState(false);
  // Set by the tap, so posts already liked when the feed loads stay still.
  const [popped, setPopped] = useState(false);
  const kind = KIND[p.kind];
  const long = !detail && p.text.length > 180;
  const photos = p.photos ?? [];
  const isPromo = p.kind === "promo";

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
          </div>
          <Meta items={[p.marketName, formatRelative(p.createdAt)]} />
        </div>
        {kind && (
          <StatusPill tone={kind.tone} icon={kind.icon}>
            {kind.label}
          </StatusPill>
        )}
        {menu ?? <IconButton icon={Icons.more} label="Post options" />}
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

      {photos.length > 0 && (
        <div className={cn("pk-post-media relative", photos.length > 1 && "pk-post-media-2")}>
          {photos.slice(0, 2).map((src, i) => {
            const pic = <Picture key={src + i} src={src} alt={p.product?.name ?? `Photo ${i + 1} from ${p.author.name}`} sizes="(min-width: 600px) 300px, 50vw" />;
            return onPhoto ? (
              <button key={src + i} type="button" className="block w-full cursor-zoom-in" aria-label={`Open photo ${i + 1} of ${photos.length}`} onClick={() => onPhoto(i)}>
                {pic}
              </button>
            ) : (
              pic
            );
          })}
          {photos.length > 2 && <span className="pk-post-count">1/{photos.length}</span>}
        </div>
      )}

      {p.product && (
        <div className={cn("pk-strip", isPromo && "pk-strip-promo")}>
          <Picture src={p.product.photo} alt={p.product.name} sizes="56px" />
          <div className="pk-strip-main">
            <Link href={p.product.href} className="pk-strip-name hover:underline">
              {p.product.name}
            </Link>
            <Price amount={p.product.price} was={p.product.wasPrice} />
            <span className="pk-meta">
              {!p.product.isService && <StockLabel stock={p.product.stock} />}
              {isPromo && p.product.endsAt && <span className="text-ink-primary">{formatEndsAt(p.product.endsAt)}</span>}
            </span>
          </div>
          {onAdd && (
            <Button
              size="sm"
              variant="primary"
              icon={Icons.add}
              onClick={onAdd}
              disabled={!p.product.isService && p.product.stock <= 0}
              aria-label={`Add ${p.product.name} to cart`}
            >
              Add
            </Button>
          )}
        </div>
      )}

      {(p.likes > 0 || p.comments > 0 || p.countLabel) && (
        <div className="pk-post-stats">
          {p.likes > 0 && likesHref ? (
            <Link href={likesHref} className="hover:underline">
              {plural(p.likes, "like")}
            </Link>
          ) : (
            <span>{p.likes > 0 ? plural(p.likes, "like") : ""}</span>
          )}
          <span>{p.countLabel ? p.countLabel : p.comments > 0 ? plural(p.comments, p.kind === "looking_for" ? "reply" : "comment", p.kind === "looking_for" ? "replies" : "comments") : ""}</span>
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

/** The feed: posts edge to edge on phones with 8px between, cards from 600px. */
export function FeedList({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("pk-stagger flex flex-col gap-2 bp-md:gap-3", className)}>{children}</div>;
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

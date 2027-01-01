"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useKept } from "@/lib/pageMemory";
import { Icons } from "@/components/icons";
import {
  Avatar,
  Banner,
  Button,
  EmptyState,
  ListRowSkeleton,
  Picture,
  Price,
  RailSection,
  SearchField,
  SheetOrDialog,
  StockLabel,
  TextArea,
  VerifiedTick,
  showToast,
} from "@/components/pk";
import { useMessageShop } from "@/components/discover/shared";
import { useAddToCart } from "@/components/product/useAddToCart";
import type { LookingValues } from "@/components/home/LookingForComposer";
import { calendarDaysBetween, formatDate, formatMoney, formatRelative, plural } from "@/lib/format";
import { productHref } from "@/lib/productLink";
import { stockWords } from "@/lib/stockCount";
import { cn } from "@/lib/utils";

/** What /api/looking/<postId> returns (see src/lib/lookingFor.ts). */
export interface LookingReply {
  shop: { id: string; name: string; logo: string | null; verified: boolean; marketName: string | null; ownerId: string };
  message: string | null;
  repliedAt: string;
  product: {
    id: string;
    slug: string | null;
    name: string;
    price: number;
    wasPrice: number | null;
    stock: number;
    isService: boolean;
    bookable: boolean;
    photo: string | null;
    hasOptions: boolean;
    shopId: string;
    shopName: string;
  } | null;
}

export interface LookingDetail {
  state: "open" | "closed" | "expired";
  text: string;
  category: { slug: string; name: string } | null;
  market: { slug: string; name: string } | null;
  budgetMin: number | null;
  budgetMax: number | null;
  image: string | null;
  expiresAt: string;
  closedAt: string | null;
  seenBy: number | null;
  replyCount: number;
  replies: LookingReply[];
  viewer: "author" | "shop" | "other";
  myShopId: string | null;
}

/** The request behind a Looking-for post; null when the post has none (older posts). */
export function useLooking(postId: string, enabled: boolean, viewerId: string | undefined) {
  const [looking, setLooking] = useKept<LookingDetail | null>(`looking:${postId}`, null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    fetch(`/api/looking/${postId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { looking: LookingDetail } | null) => active && setLooking(d?.looking ?? null))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [postId, enabled, viewerId, version, setLooking]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { looking, reload };
}

export function editValues(l: LookingDetail): LookingValues {
  return {
    text: l.text,
    category: l.category?.slug ?? "",
    market: l.market?.slug ?? "",
    budgetMin: l.budgetMin ? String(Math.round(l.budgetMin)) : "",
    budgetMax: l.budgetMax ? String(Math.round(l.budgetMax)) : "",
    image: l.image,
  };
}

function repliedWhen(at: string) {
  const days = calendarDaysBetween(at, new Date());
  if (days === 0) return "Replied today";
  if (days === 1) return "Replied yesterday";
  return `Replied ${formatRelative(at)}`;
}

/** "In 6 days", "Tomorrow", "Today"; past tense once it's down. */
export function comesDown(l: LookingDetail) {
  if (l.state === "closed") return l.closedAt ? `Closed ${formatDate(l.closedAt)}` : "Closed";
  if (l.state === "expired") return `Came down ${formatDate(l.expiresAt)}`;
  const days = calendarDaysBetween(new Date(), l.expiresAt);
  if (days <= 0) return "Today";
  if (days === 1) return "Tomorrow";
  return `In ${days} days`;
}

/** One shop's answer: who, what they said, the product, Message and Add to cart. */
function ReplyCard({ reply, own, returnTo }: { reply: LookingReply; own?: boolean; returnTo: string }) {
  const { addOrChoose, canBuy } = useAddToCart();
  const { message, messaging } = useMessageShop();
  const p = reply.product;
  const canAdd = Boolean(p && canBuy && !own && (p.isService || p.stock > 0));
  return (
    <article className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4">
      <header className="flex items-center gap-3">
        <Avatar name={reply.shop.name} src={reply.shop.logo} kind="shop" size="md" soft />
        <div className="flex min-w-0 flex-col">
          <Link href={`/s/${reply.shop.id}`} className="flex items-center gap-1 truncate text-body font-semibold text-ink hover:underline">
            <span className="truncate">{reply.shop.name}</span>
            {reply.shop.verified && <VerifiedTick />}
          </Link>
          <span className="text-caption text-ink-muted">
            {[reply.shop.marketName, repliedWhen(reply.repliedAt)].filter(Boolean).join(" · ")}
          </span>
        </div>
      </header>
      {reply.message && <p className="m-0 whitespace-pre-line text-body text-ink">{reply.message}</p>}
      {p && (
        <Link href={productHref(p)} className="flex items-center gap-3 rounded-[var(--radius-md)] bg-fill-muted p-2 hover:bg-fill-hover">
          <Picture src={p.photo} alt="" sizes="64px" className="size-16 flex-none rounded-[var(--radius-sm)]" />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate text-body-sm font-medium text-ink">{p.name}</span>
            <Price amount={p.price} was={p.wasPrice} />
            {!p.isService && <StockLabel stock={p.stock} />}
          </span>
        </Link>
      )}
      {!own && (
        <div className="grid grid-cols-2 gap-2">
          <Button icon={Icons.messages} loading={messaging} onClick={() => void message({ name: reply.shop.name, ownerId: reply.shop.ownerId }, returnTo, p ? { productId: p.id } : undefined)}>
            Message
          </Button>
          {p && canAdd ? (
            <Button
              variant="primary"
              icon={p.bookable ? Icons.time : Icons.add}
              onClick={() =>
                addOrChoose({ id: p.id, slug: p.slug, name: p.name, price: p.price, wasPrice: p.wasPrice, photo: p.photo, stock: p.isService ? 1 : p.stock, isService: p.isService, bookable: p.bookable, shopId: p.shopId, shopName: p.shopName, hasOptions: p.hasOptions })
              }
            >
              {p.bookable ? "Book" : "Add to cart"}
            </Button>
          ) : p ? (
            <Button disabled>Sold out</Button>
          ) : null}
        </div>
      )}
    </article>
  );
}

/** The buyer's page: every shop's answer, cheapest first. */
export function ShopReplies({ looking, returnTo }: { looking: LookingDetail; returnTo: string }) {
  const n = looking.replies.length;
  return (
    <section className="flex flex-col gap-3 px-4 pt-4 lg:px-0 lg:pt-0" aria-labelledby="shop-replies">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="shop-replies" className="m-0 text-body font-semibold text-ink">
          Replies from shops{n > 0 ? ` (${n})` : ""}
        </h2>
        {n > 1 && <span className="text-caption text-ink-muted">Cheapest first</span>}
      </div>
      {n === 0 ? (
        <div className="rounded-[var(--radius-lg)] border border-line bg-surface">
          <EmptyState icon={Icons.shop} title={looking.state === "open" ? "No shop replies yet" : "No shop replied"} className="py-8">
            {looking.state === "open"
              ? "Shops that have it reply with a product. We'll let you know when one does."
              : "Post again with a little more detail, or a wider budget."}
          </EmptyState>
        </div>
      ) : (
        <div className="pk-stagger grid gap-3 lg:grid-cols-2">
          {looking.replies.map((r, i) => (
            <div key={r.shop.id} style={{ ["--i" as string]: i }}>
              <ReplyCard reply={r} returnTo={returnTo} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** Desktop rail (and phone, under the post): how it's doing, Edit and Close. */
export function YourPostCard({ looking, onEdit, onClose }: { looking: LookingDetail; onEdit: () => void; onClose: () => void }) {
  const open = looking.state === "open";
  const rows: [string, string][] = [
    ["Seen by", plural(looking.seenBy ?? 0, "person", "people")],
    ["Shop replies", String(looking.replyCount)],
    [open ? "Comes down" : "Status", comesDown(looking)],
  ];
  return (
    <RailSection title="Your post">
      <dl className="m-0 flex flex-col gap-2">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-3 text-body-sm">
            <dt className="text-ink-muted">{k}</dt>
            <dd className="m-0 font-medium text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      {open ? (
        <>
          <div className="flex gap-2">
            <Button size="sm" icon={Icons.edit} onClick={onEdit}>
              Edit
            </Button>
            <Button size="sm" variant="danger-quiet" onClick={onClose}>
              Close post
            </Button>
          </div>
          <p className="m-0 text-caption text-ink-muted">Close it when you have found what you need, so shops stop replying.</p>
        </>
      ) : (
        <p className="m-0 text-caption text-ink-muted">Shops can&rsquo;t reply any more. Still looking? Post again.</p>
      )}
    </RailSection>
  );
}

/** Say when it's no longer taking replies. */
export function ClosedNotice({ looking, mine, className }: { looking: LookingDetail; mine?: boolean; className?: string }) {
  if (looking.state === "open") return null;
  const closed = looking.state === "closed";
  return (
    <Banner tone="plain" title={closed ? (mine ? "You closed this post" : "This post is closed") : "This post has come down"} className={className}>
      {mine
        ? "It's out of the feed and shops can't reply. Still looking? Post again."
        : closed
          ? "They found what they needed, so shops can't reply any more."
          : "Looking-for posts come down after 7 days, so shops can't reply any more."}
    </Banner>
  );
}

interface ShopProduct {
  id: string;
  name: string;
  price: number;
  images?: string[];
  stock?: number;
  isService?: boolean;
}

/** A shop's side: reply with a product, or see (and change) the reply it sent. */
export function ShopReplyPanel({ looking, postId, buyerName, onSent, className }: { looking: LookingDetail; postId: string; buyerName: string; onSent: () => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const mine = looking.replies[0];
  if (looking.state !== "open" && !mine) return null;
  return (
    <section className={cn("flex flex-col gap-3", className)} aria-labelledby="your-reply">
      {mine ? (
        <>
          <div className="flex items-center justify-between gap-3">
            <h2 id="your-reply" className="m-0 text-body font-semibold text-ink">
              Your reply
            </h2>
            {looking.state === "open" && (
              <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
                Change
              </Button>
            )}
          </div>
          <ReplyCard reply={mine} own returnTo={`/post/${postId}`} />
          <p className="m-0 text-caption text-ink-muted">{buyerName} sees it here and in your chat.</p>
        </>
      ) : (
        <div className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4">
          <div className="flex flex-col gap-1">
            <h2 id="your-reply" className="m-0 text-body font-semibold text-ink">
              Have it in your shop?
            </h2>
            <p className="m-0 text-body-sm text-ink-muted">
              Reply with the product. {buyerName} gets it in chat and can order straight away.
            </p>
          </div>
          <Button variant="primary" icon={Icons.products} onClick={() => setOpen(true)} className="self-start">
            Reply with a product
          </Button>
        </div>
      )}
      {looking.myShopId && <ReplySheet open={open} onOpenChange={setOpen} shopId={looking.myShopId} postId={postId} initial={mine} onSent={onSent} />}
    </section>
  );
}

function ReplySheet({
  open,
  onOpenChange,
  shopId,
  postId,
  initial,
  onSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shopId: string;
  postId: string;
  initial?: LookingReply;
  onSent: () => void;
}) {
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState<ShopProduct[] | null | undefined>(undefined);
  const [chosen, setChosen] = useState<string | null>(initial?.product?.id ?? null);
  const [note, setNote] = useState(initial?.message ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setChosen(initial?.product?.id ?? null);
      setNote(initial?.message ?? "");
      setError(null);
    }
  }

  useEffect(() => {
    if (!open) return;
    let active = true;
    // Load the shop's inventory right away when the sheet opens; debounce only while typing.
    const delay = query.trim() ? 250 : 0;
    const t = setTimeout(() => {
      const q = query.trim() ? `&search=${encodeURIComponent(query.trim())}` : "";
      fetch(`/api/products?shopId=${shopId}&limit=50${q}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error("products"))))
        .then((d: { products?: ShopProduct[] }) => active && setProducts(d.products ?? []))
        .catch(() => active && setProducts(null));
    }, delay);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [open, query, shopId]);

  const send = async () => {
    if (!chosen) {
      setError("Choose the product you have.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/looking/${postId}/replies`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: chosen, message: note.trim() || null }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn't send your reply. Try again.");
        return;
      }
      onOpenChange(false);
      showToast("Reply sent. It's in your chat too.");
      onSent();
    } catch {
      setError("Couldn't send your reply. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const action = (
    <Button variant="primary" size="lg" block loading={busy} onClick={() => void send()}>
      Send reply
    </Button>
  );

  return (
    <SheetOrDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Reply with a product"
      footer={action}
      actions={
        <>
          <Button onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={() => void send()}>
            Send reply
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <SearchField label="Search your products" placeholder="Search your products" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div role="radiogroup" aria-label="Your products" className="-mx-4 max-h-[36dvh] overflow-y-auto sm:-mx-6">
          {products === undefined ? (
            Array.from({ length: 3 }, (_, i) => <ListRowSkeleton key={i} />)
          ) : products === null ? (
            <p className="m-0 px-4 py-6 text-center text-body-sm text-ink-muted">Couldn&rsquo;t load your products. Try again.</p>
          ) : products.length === 0 ? (
            <EmptyState icon={Icons.products} title="No products found" className="py-6">
              {query ? "Try another word." : "Add the product to your shop first, then reply."}
            </EmptyState>
          ) : (
            products.map((p) => {
              const on = chosen === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setChosen(p.id)}
                  className={cn("pk-row w-full text-left hover:bg-fill-muted", on && "bg-brand-soft hover:bg-brand-soft")}
                >
                  <Picture src={p.images?.[0]} alt="" sizes="48px" className="size-12 shrink-0 rounded-[var(--radius-sm)]" />
                  <span className="pk-row-main">
                    <span className="pk-row-title">{p.name}</span>
                    <span className="pk-row-sub">
                      {formatMoney(p.price)}
                      {!p.isService && typeof p.stock === "number" ? ` · ${stockWords(p.stock)}` : ""}
                    </span>
                  </span>
                  {on && <Icons.success className="pk-ico flex-none text-ink-brand" aria-hidden />}
                </button>
              );
            })
          )}
        </div>
        <TextArea
          label="Message"
          optional
          rows={2}
          maxLength={300}
          placeholder="Original, with 3 months warranty. You can test it at the shop."
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        {error && (
          <p className="pk-help pk-help-error m-0" role="alert">
            <Icons.error className="pk-ico-sm" aria-hidden />
            <span>{error}</span>
          </p>
        )}
      </div>
    </SheetOrDialog>
  );
}

"use client";

import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { Eye } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ElementType, type ReactNode } from "react";
import { Icons } from "@/components/icons";
import {
  Banner,
  BottomSheet,
  Button,
  Dialog,
  EmptyState,
  FeedPost,
  IconButton,
  ListRowSkeleton,
  Picture,
  Price,
  SearchField,
  StatusPill,
  StockLabel,
  Switch,
  TextArea,
  showToast,
  useIsWide,
  type FeedPostData,
  type PostKind,
} from "@/components/pk";
import { useUpload } from "@/hooks/useUpload";
import { cdnUrl } from "@/lib/cdnImage";
import { formatDate, formatMoney } from "@/lib/format";
import { priceMismatch } from "@/lib/textPrices";
import { cn } from "@/lib/utils";
import type { OwnShopInfo } from "./useOwnShop";

export type ComposeKind = "arrival" | "promotion" | "featured" | "post";

const KINDS: { kind: ComposeKind; label: string; title: string; text: string; icon: ElementType }[] = [
  { kind: "arrival", label: "New arrival", title: "New arrival", text: "Show something new in your shop.", icon: Icons.newArrival },
  { kind: "promotion", label: "Promotion", title: "New promotion", text: "Lower the price for a few days. Shows a sale tag.", icon: Icons.promo },
  { kind: "featured", label: "Featured", title: "Featured post", text: "Push one product to the top of nearby feeds.", icon: Icons.featured },
  { kind: "post", label: "Just a post", title: "New post", text: "Share news, a photo or opening times.", icon: Icons.edit },
];

const CARD_KIND: Record<ComposeKind, PostKind> = { arrival: "new_arrival", promotion: "promo", featured: "featured", post: "post" };
const TEXT_MAX = 300;
const PHOTOS_MAX = 6;
const DAY = 86_400_000;

interface ShopProduct {
  id: string;
  name: string;
  price: number;
  images?: string[];
  stock?: number;
  isService?: boolean;
  /** A real service: the post's button says Book. */
  bookable?: boolean;
}

interface Draft {
  kind: ComposeKind;
  product: ShopProduct | null;
  promoPrice: string;
  endsOn: string;
  text: string;
  images: string[];
  /** "Show whole photos": the post's photos are fitted, never cropped. */
  whole?: boolean;
  /** Where the product is in each photo, tapped by the seller (0 to 1). */
  focus?: Record<string, [number, number]>;
}

const blank = (kind: ComposeKind): Draft => ({ kind, product: null, promoPrice: "", endsOn: "", text: "", images: [] });

/* ------------------------------------------------------------ Dates (Lusaka) */

function lusakaToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lusaka" }).format(now);
}
function addDays(date: string, days: number) {
  return new Date(new Date(`${date}T12:00:00+02:00`).getTime() + days * DAY).toISOString().slice(0, 10);
}
/** The coming Sunday: "until the weekend". On a Sunday, the next one. */
function nextSunday(today: string) {
  const weekday = new Date(`${today}T12:00:00+02:00`).getUTCDay();
  return addDays(today, weekday === 0 ? 7 : 7 - weekday);
}
const dayLabel = (date: string) => formatDate(new Date(`${date}T12:00:00+02:00`));

/* ------------------------------------------------------------ Drafts */

const draftKey = (shopId: string) => `pakalale-shop-draft:${shopId}`;
function readDraft(shopId: string): Draft | null {
  try {
    const raw = localStorage.getItem(draftKey(shopId));
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------ The composer */

interface ShopComposerProps {
  shop: OwnShopInfo;
  /** Which kind to open on; "choose" shows the type list first on phones. */
  open: ComposeKind | "choose" | null;
  onClose: () => void;
  onPosted?: () => void;
  /** Featured is allowed once every 7 days; when not, say from when. */
  featured: { activeUntil: string | null; nextAt: string | null };
}

export function ShopComposer({ shop, open, onClose, onPosted, featured }: ShopComposerProps) {
  const router = useRouter();
  const wide = useIsWide("(min-width: 1024px)");
  const [draft, setDraft] = useState<Draft>(blank("post"));
  const [step, setStep] = useState<"choose" | "form" | "preview">("form");
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [restored, setRestored] = useState(false);
  // Starts empty: it can mount already open (a link, or a tap while the shop loads).
  const [openedAs, setOpenedAs] = useState<ShopComposerProps["open"]>(null);

  // Each opening starts from the kind asked for, or from a saved draft.
  if (open !== openedAs) {
    setOpenedAs(open);
    if (open) {
      const saved = readDraft(shop.id);
      const kind: ComposeKind = open === "choose" ? (saved?.kind ?? "arrival") : open;
      const useSaved = Boolean(saved && (open === "choose" || saved.kind === open));
      setDraft(useSaved && saved ? saved : blank(kind));
      setRestored(useSaved);
      setStep(open === "choose" && !wide ? "choose" : "form");
      setPicking(false);
      setError(null);
    }
  }

  const set = (change: Partial<Draft>) => setDraft((d) => ({ ...d, ...change }));
  const meta = KINDS.find((k) => k.kind === draft.kind)!;
  const needsProduct = draft.kind !== "post";
  const featuredBlocked = draft.kind === "featured" && Boolean(featured.activeUntil || featured.nextAt);

  const check = (): string | null => {
    if (needsProduct && !draft.product) return "Choose the product this post is about.";
    if (draft.kind === "promotion") {
      const promo = Number(draft.promoPrice);
      if (!promo) return "Enter the promo price.";
      if (draft.product && promo >= draft.product.price) return `The promo price has to be lower than ${formatMoney(draft.product.price)}.`;
      if (!draft.endsOn) return "Choose when the promotion ends.";
    }
    if (draft.text.trim().length < 2) return "Write a line or two about it.";
    return null;
  };

  const preview = () => {
    const problem = check();
    setError(problem);
    if (!problem) setStep("preview");
  };

  const submit = async () => {
    const problem = check();
    if (problem) {
      setError(problem);
      setStep("form");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/shop/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: draft.kind,
          text: draft.text,
          images: draft.images,
          showWhole: Boolean(draft.whole),
          focus: draft.focus ?? {},
          productId: draft.product?.id ?? null,
          promoPrice: draft.kind === "promotion" ? Number(draft.promoPrice) : null,
          endsOn: draft.kind === "promotion" ? draft.endsOn : null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { postId?: string; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn't post. Try again.");
        setStep("form");
        return;
      }
      localStorage.removeItem(draftKey(shop.id));
      onClose();
      showToast(draft.kind === "promotion" ? "Promotion is live" : "Posted", { action: { label: "See post", onClick: () => router.push(`/post/${data.postId}`) } });
      onPosted?.();
    } catch {
      setError("Couldn't post. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const saveDraft = () => {
    localStorage.setItem(draftKey(shop.id), JSON.stringify(draft));
    showToast("Draft saved");
    onClose();
  };

  const card = toPreview(shop, draft);
  const form = (
    <ComposeForm
      shop={shop}
      draft={draft}
      set={set}
      picking={picking}
      setPicking={setPicking}
      featured={featured}
      error={error}
      restored={restored}
      onDiscardDraft={() => {
        localStorage.removeItem(draftKey(shop.id));
        setDraft(blank(draft.kind));
        setRestored(false);
      }}
    />
  );

  /* Desktop: one dialog, the form beside its preview. */
  if (wide) {
    return (
      <Dialog
        open={Boolean(open)}
        onOpenChange={(o) => !o && onClose()}
        title="New post"
        closeButton
        className="max-h-[calc(100dvh-48px)] w-full max-w-[920px] overflow-y-auto"
        actions={
          <>
            <Button variant="ghost" onClick={saveDraft} className="mr-auto sm:mr-0">
              Save draft
            </Button>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" loading={busy} disabled={featuredBlocked} onClick={() => void submit()}>
              Post
            </Button>
          </>
        }
      >
        <KindTabs value={draft.kind} onChange={(kind) => set({ kind })} />
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0">{form}</div>
          <div className="flex min-w-0 flex-col gap-2">
            <span className="pk-label">Preview</span>
            <div className="overflow-hidden rounded-[var(--radius-lg)] border border-line-strong">
              <FeedPost post={card} className="!rounded-none !border-0" />
            </div>
          </div>
        </div>
      </Dialog>
    );
  }

  /* Phones: choose a type in a sheet, then a full page for the form and its preview. */
  return (
    <>
      <BottomSheet open={Boolean(open) && step === "choose"} onOpenChange={(o) => !o && onClose()} title="What do you want to post?">
        <div className="flex flex-col gap-2 pb-2">
          {KINDS.map((k) => (
            <button
              key={k.kind}
              type="button"
              onClick={() => {
                if (k.kind !== draft.kind) setDraft(blank(k.kind));
                setStep("form");
              }}
              className="flex min-h-16 items-center gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-3 text-left hover:bg-fill-hover"
            >
              <span className="grid size-10 flex-none place-items-center rounded-[var(--radius-md)] bg-brand-soft text-ink-brand">
                <k.icon className="pk-ico" aria-hidden />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-body font-semibold text-ink">{k.label}</span>
                <span className="text-body-sm text-ink-muted">{k.text}</span>
              </span>
              <Icons.open className="pk-ico flex-none text-ink-muted" aria-hidden />
            </button>
          ))}
        </div>
      </BottomSheet>

      <BaseDialog.Root open={Boolean(open) && step !== "choose"} onOpenChange={(o) => !o && onClose()}>
        <BaseDialog.Portal>
          <BaseDialog.Popup className="pk-anim-fade fixed inset-0 z-[var(--z-sheet)] flex flex-col bg-bg outline-none">
            <header className="flex h-14 flex-none items-center gap-2 border-b border-line bg-surface px-2">
              {step === "preview" ? (
                <IconButton icon={Icons.back} label="Back to editing" onClick={() => setStep("form")} />
              ) : (
                <BaseDialog.Close className="pk-iconbtn" aria-label="Close">
                  <Icons.close className="pk-ico" aria-hidden />
                </BaseDialog.Close>
              )}
              <BaseDialog.Title className="m-0 flex-1 text-title-sm font-semibold text-ink">{step === "preview" ? "Preview" : meta.title}</BaseDialog.Title>
            </header>
            <div className="flex-1 overflow-y-auto">
              {step === "preview" ? (
                <div className="flex flex-col gap-3 pt-3">
                  <Banner tone="info" icon={Eye} className="mx-4">
                    This is how buyers will see your post in the feed.
                  </Banner>
                  <FeedPost post={card} />
                </div>
              ) : (
                <div className="px-4 pb-6 pt-4">{form}</div>
              )}
            </div>
            <footer className="pk-actionbar grid grid-cols-2">
              {step === "preview" ? (
                <>
                  <Button size="lg" onClick={() => setStep("form")}>
                    Edit
                  </Button>
                  <Button variant="primary" size="lg" loading={busy} onClick={() => void submit()}>
                    Post now
                  </Button>
                </>
              ) : (
                <>
                  <Button size="lg" onClick={preview} disabled={picking}>
                    Preview
                  </Button>
                  <Button variant="primary" size="lg" loading={busy} disabled={featuredBlocked || picking} onClick={() => void submit()}>
                    Post
                  </Button>
                </>
              )}
            </footer>
          </BaseDialog.Popup>
        </BaseDialog.Portal>
      </BaseDialog.Root>
    </>
  );
}

function KindTabs({ value, onChange }: { value: ComposeKind; onChange: (k: ComposeKind) => void }) {
  return (
    <div role="group" aria-label="Kind of post" className="flex flex-wrap gap-2">
      {KINDS.map((k) => (
        <button key={k.kind} type="button" aria-pressed={value === k.kind} onClick={() => onChange(k.kind)} className="pk-chip">
          {k.label}
        </button>
      ))}
    </div>
  );
}

/** The post as buyers will see it, from what's in the form. */
function toPreview(shop: OwnShopInfo, d: Draft): FeedPostData {
  const promo = d.kind === "promotion" && d.product && Number(d.promoPrice) > 0 && Number(d.promoPrice) < d.product.price;
  return {
    id: "preview",
    kind: CARD_KIND[d.kind],
    author: { name: shop.name, avatar: shop.logo, isShop: true, verified: shop.verified },
    marketName: shop.marketName,
    createdAt: new Date(),
    text: d.text.trim() || "What you write shows here.",
    photos: d.images.length ? d.images.map((url) => ({ url, showWhole: Boolean(d.whole), focus: d.focus?.[url] })) : (d.product?.images?.slice(0, 1) ?? []).map((url) => ({ url })),
    product:
      d.kind !== "post" && d.product
        ? {
            name: d.product.name,
            price: promo ? Number(d.promoPrice) : d.product.price,
            wasPrice: promo ? d.product.price : null,
            stock: d.product.isService ? 1 : (d.product.stock ?? 0),
            isService: d.product.isService,
            bookable: d.product.bookable,
            photo: d.product.images?.[0] ?? null,
            href: "#",
            endsAt: promo && d.endsOn ? new Date(`${d.endsOn}T12:00:00+02:00`) : null,
          }
        : null,
    likes: 0,
    comments: 0,
    href: "#",
  };
}

/* ------------------------------------------------------------ The form */

function ComposeForm({
  shop,
  draft,
  set,
  picking,
  setPicking,
  featured,
  error,
  restored,
  onDiscardDraft,
}: {
  shop: OwnShopInfo;
  draft: Draft;
  set: (change: Partial<Draft>) => void;
  picking: boolean;
  setPicking: (v: boolean) => void;
  featured: { activeUntil: string | null; nextAt: string | null };
  error: string | null;
  restored: boolean;
  onDiscardDraft: () => void;
}) {
  const today = useMemo(() => lusakaToday(), []);
  const ends = useMemo(
    () => [
      { label: dayLabel(nextSunday(today)), value: nextSunday(today) },
      { label: "In 1 week", value: addDays(today, 7) },
      { label: "In 2 weeks", value: addDays(today, 14) },
    ],
    [today],
  );
  const pickedOther = Boolean(draft.endsOn) && !ends.some((e) => e.value === draft.endsOn);
  const [pickDate, setPickDate] = useState(pickedOther);
  const product = draft.product;
  const promo = Number(draft.promoPrice);
  // Waits for the promo price: until then there is nothing to compare with.
  const wrongPrice =
    draft.product && (draft.kind !== "promotion" || promo > 0)
      ? priceMismatch(draft.text, draft.kind === "promotion" ? promo : draft.product.price, draft.product.price)
      : null;
  const off = product && promo > 0 && promo < product.price ? Math.round((1 - promo / product.price) * 100) : null;

  if (picking) {
    return (
      <ProductList
        shopId={shop.id}
        onPick={(p) => {
          set({ product: p, promoPrice: "" });
          setPicking(false);
        }}
        onCancel={() => setPicking(false)}
      />
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        {draft.kind === "promotion" && (
          <>
            <StatusPill tone="sale" icon={Icons.promo}>
              Promotion
            </StatusPill>
            <span className="text-caption text-ink-muted">Shows in Deals and nearby feeds</span>
          </>
        )}
        {draft.kind === "featured" && (
          <>
            <StatusPill tone="brand" icon={Icons.featured}>
              Featured
            </StatusPill>
            <span className="text-caption text-ink-muted">Top of nearby feeds for 48 hours</span>
          </>
        )}
      </div>

      {restored && (
        <Banner tone="plain" title="Your draft is back" actions={<Button size="sm" variant="ghost" onClick={onDiscardDraft}>Start over</Button>}>
          Carry on where you left off.
        </Banner>
      )}

      {draft.kind === "featured" && (featured.activeUntil || featured.nextAt) && (
        <Banner tone="warning" title={featured.activeUntil ? "A featured post is already running" : "Featured is used for this week"}>
          {featured.activeUntil
            ? `It stays at the top until ${formatDate(featured.activeUntil)}. One featured post at a time.`
            : `You can feature a product again from ${formatDate(featured.nextAt!)}. Post a new arrival or a promotion meanwhile.`}
        </Banner>
      )}

      {draft.kind !== "post" && (
        <div className="pk-field">
          <span className="pk-label">Product</span>
          {product ? (
            <div className="flex items-center gap-3 rounded-[var(--radius-md)] bg-fill-muted p-2">
              <Picture src={product.images?.[0]} alt="" sizes="64px" className="size-16 flex-none rounded-[var(--radius-sm)]" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-body-sm font-medium text-ink">{product.name}</span>
                <Price amount={product.price} />
                {!product.isService && typeof product.stock === "number" && <StockLabel stock={product.stock} />}
              </span>
              <Button variant="ghost" size="sm" onClick={() => setPicking(true)}>
                Change
              </Button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setPicking(true)}
              className="flex min-h-16 items-center gap-3 rounded-[var(--radius-md)] border border-dashed border-line-strong p-3 text-left text-body font-medium text-ink-brand hover:bg-fill-hover"
            >
              <Icons.products className="pk-ico" aria-hidden />
              Choose a product
            </button>
          )}
        </div>
      )}

      {draft.kind === "promotion" && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="pk-field">
              <label className="pk-label" htmlFor="promo-price">
                Promo price
              </label>
              <div className="pk-input">
                <span className="pk-prefix">K</span>
                <input id="promo-price" inputMode="numeric" value={draft.promoPrice} onChange={(e) => set({ promoPrice: e.target.value.replace(/[^\d]/g, "").slice(0, 7) })} />
              </div>
            </div>
            <div className="pk-field">
              <label className="pk-label" htmlFor="normal-price">
                Normal price
              </label>
              {/* The product's own price: a promotion can't invent a higher "was". */}
              <div className="pk-input pk-input-disabled">
                <span className="pk-prefix">K</span>
                <input id="normal-price" value={product ? String(product.price) : ""} readOnly disabled aria-describedby="normal-help" />
              </div>
            </div>
          </div>
          <p id="normal-help" className="pk-help m-0 -mt-3">
            {off ? `${off}% off ${formatMoney(product!.price)}` : product ? `Lower than ${formatMoney(product.price)}. Change the normal price in Products.` : "Choose the product first."}
          </p>

          <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
            <legend className="pk-label mb-2 p-0">Ends</legend>
            <div className="flex flex-wrap gap-2">
              {ends.map((e) => (
                <EndChip key={e.value} selected={!pickDate && draft.endsOn === e.value} onClick={() => { setPickDate(false); set({ endsOn: e.value }); }}>
                  {e.label}
                </EndChip>
              ))}
              <EndChip selected={pickDate} onClick={() => setPickDate(true)}>
                Pick a date
              </EndChip>
            </div>
            {pickDate && (
              <div className="pk-input max-w-60">
                <input type="date" aria-label="Last day of the promotion" min={today} max={addDays(today, 60)} value={draft.endsOn} onChange={(e) => set({ endsOn: e.target.value })} />
              </div>
            )}
            {draft.endsOn && product && (
              <p className="pk-help m-0">
                The price goes back to {formatMoney(product.price)} at the end of {dayLabel(draft.endsOn)}.
              </p>
            )}
          </fieldset>
        </>
      )}

      <TextArea
        label="What do you want to say?"
        rows={3}
        maxLength={TEXT_MAX}
        placeholder={
          draft.kind === "promotion"
            ? "Graduation season. Book your photo shoot this week and get 4 prints free."
            : draft.kind === "post"
              ? "Open on the holiday from 09:00 to 14:00."
              : "New Stock"
        }
        value={draft.text}
        onChange={(e) => set({ text: e.target.value })}
      />
      {wrongPrice && <Banner tone="warning" icon={Icons.warning} title={wrongPrice} />}

      <Photos
        images={draft.images}
        onChange={(images) => set({ images })}
        whole={Boolean(draft.whole)}
        onWhole={(whole) => set({ whole })}
        focus={draft.focus ?? {}}
        onFocus={(focus) => set({ focus })}
      />

      {error && (
        <p className="pk-help pk-help-error m-0" role="alert">
          <Icons.error className="pk-ico-sm" aria-hidden />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

function EndChip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={selected} onClick={onClick} className="pk-chip pk-chip-outline relative after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-['']">
      {children}
    </button>
  );
}

function Photos({
  images,
  onChange,
  whole,
  onWhole,
  focus,
  onFocus,
}: {
  images: string[];
  onChange: (images: string[]) => void;
  whole: boolean;
  onWhole: (whole: boolean) => void;
  focus: Record<string, [number, number]>;
  onFocus: (focus: Record<string, [number, number]>) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const { upload, uploading } = useUpload({ folder: "pakalale/posts", type: "image" });
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setFailed(false);
    const room = PHOTOS_MAX - images.length;
    const added: string[] = [];
    for (const file of Array.from(files).slice(0, room)) {
      const result = await upload(file);
      if (result) added.push(result.url);
      else setFailed(true);
    }
    if (added.length) onChange([...images, ...added]);
  };
  return (
    <div className="pk-field">
      <span className="pk-label">
        Photos<span className="pk-opt"> (up to {PHOTOS_MAX})</span>
      </span>
      <input ref={input} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void add(e.target.files)} />
      <div className="flex flex-wrap gap-2">
        {images.map((src, i) => (
          <div key={src} className="relative size-[72px]">
            <button type="button" onClick={() => setPicking(src)} aria-label={`Photo ${i + 1}: show where the product is`} className="block rounded-[var(--radius-md)]">
              <Picture src={src} alt="" sizes="72px" focus={focus[src]} className="size-[72px] rounded-[var(--radius-md)]" />
              {focus[src] && <span className="pk-focus-dot pk-focus-dot-sm" style={{ left: `${focus[src][0] * 100}%`, top: `${focus[src][1] * 100}%` }} aria-hidden />}
            </button>
            <IconButton icon={Icons.close} label={`Remove photo ${i + 1}`} variant="float" className="absolute -right-3 -top-3" onClick={() => onChange(images.filter((x) => x !== src))} />
          </div>
        ))}
        {images.length < PHOTOS_MAX && (
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={uploading}
            aria-label="Add photos"
            className={cn("grid size-[72px] place-items-center rounded-[var(--radius-md)] border border-dashed border-line-strong text-ink-muted hover:bg-fill-hover", uploading && "animate-pulse")}
          >
            <Icons.add className="pk-ico" aria-hidden />
          </button>
        )}
      </div>
      {images.length > 0 && <p className="pk-help m-0">Tap a photo to show where the product is, so it stays in view when the photo is cropped.</p>}
      <FocusPicker
        src={picking}
        point={picking ? focus[picking] : undefined}
        onClose={() => setPicking(null)}
        onPick={(point) => {
          if (!picking) return;
          const next = { ...focus };
          if (point) next[picking] = point;
          else delete next[picking];
          onFocus(next);
          setPicking(null);
        }}
      />
      {images.length > 0 && (
        <Switch
          label="Show whole photos"
          description="For flyers, price lists and wide shots: nothing is cut off. Otherwise photos are cropped to fit, around the product."
          checked={whole}
          onChange={(e) => onWhole(e.target.checked)}
        />
      )}
      {failed && (
        <p className="pk-help pk-help-error m-0" role="alert">
          <Icons.error className="pk-ico-sm" aria-hidden />
          <span>A photo didn&rsquo;t upload. Try again.</span>
        </p>
      )}
    </div>
  );
}

/**
 * Tap where the product is. The whole photo shows (never cropped here); the
 * point is kept from 0 to 1 across and down, so it fits any size the photo is
 * shown at.
 */
export function FocusPicker({ src, point, onClose, onPick }: { src: string | null; point?: [number, number]; onClose: () => void; onPick: (point: [number, number] | null) => void }) {
  const [chosen, setChosen] = useState<[number, number] | null>(null);
  const [openFor, setOpenFor] = useState<string | null>(null);
  // A different photo starts from its own saved point.
  if (src !== openFor) {
    setOpenFor(src);
    setChosen(point ?? null);
  }
  const shown = chosen ?? point ?? null;
  return (
    <Dialog
      open={Boolean(src)}
      onOpenChange={(open) => !open && onClose()}
      title="Where is the product?"
      description="Tap it. When the photo is cropped to fit, this part stays in view."
      actions={
        <>
          <Button onClick={() => onPick(null)}>Reset</Button>
          <Button variant="primary" onClick={() => onPick(shown)} disabled={!shown}>
            Done
          </Button>
        </>
      }
    >
      {src && (
        <div className="flex justify-center rounded-[var(--radius-md)] bg-inset">
          <span className="relative inline-block">
            {/* The whole photo, so the tap lands where the seller sees it. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={cdnUrl(src, 720)}
              alt="Your photo"
              className="block max-h-[55vh] w-auto max-w-full cursor-crosshair select-none"
              draggable={false}
              onClick={(e) => {
                const box = e.currentTarget.getBoundingClientRect();
                const clamp = (n: number) => Math.min(1, Math.max(0, Math.round(n * 1000) / 1000));
                setChosen([clamp((e.clientX - box.left) / box.width), clamp((e.clientY - box.top) / box.height)]);
              }}
            />
            {shown && <span className="pk-focus-dot" style={{ left: `${shown[0] * 100}%`, top: `${shown[1] * 100}%` }} aria-hidden />}
          </span>
        </div>
      )}
    </Dialog>
  );
}

/** Pick one of the shop's products, in place of the form. */
function ProductList({ shopId, onPick, onCancel }: { shopId: string; onPick: (p: ShopProduct) => void; onCancel: () => void }) {
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState<ShopProduct[] | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    const t = setTimeout(() => {
      const q = query.trim().toLowerCase();
      // The shop's own list: hidden products can't be posted, and products
      // without a stock count read like services (no stock line).
      fetch("/api/shop/products")
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error("products"))))
        .then((d: { products?: { id: string; name: string; price: number; photo: string | null; stock: number; stockState: string; visible: boolean }[] }) => {
          if (!active) return;
          const rows = (d.products ?? []).filter((p) => p.visible && (!q || p.name.toLowerCase().includes(q)));
          setProducts(rows.slice(0, 40).map((p) => ({ id: p.id, name: p.name, price: p.price, images: p.photo ? [p.photo] : [], stock: p.stock, isService: p.stockState === "service" || p.stockState === "uncounted", bookable: p.stockState === "service" })));
        })
        .catch(() => active && setProducts(null));
    }, query ? 250 : 0);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [query, shopId]);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="pk-label">Choose a product</span>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Back
        </Button>
      </div>
      <SearchField label="Search your products" placeholder="Search your products" value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="-mx-4 flex flex-col sm:mx-0">
        {products === undefined ? (
          Array.from({ length: 4 }, (_, i) => <ListRowSkeleton key={i} />)
        ) : products === null ? (
          <p className="m-0 px-4 py-6 text-center text-body-sm text-ink-muted">Couldn&rsquo;t load your products. Try again.</p>
        ) : products.length === 0 ? (
          <EmptyState icon={Icons.products} title={query ? "No products found" : "No products yet"} className="py-6" action={query ? undefined : <Button href="/shop/products/new">Add a product</Button>}>
            {query ? "Try another word." : "Add a product first, then post about it."}
          </EmptyState>
        ) : (
          products.map((p) => (
            <button key={p.id} type="button" onClick={() => onPick(p)} className="pk-row w-full text-left hover:bg-fill-muted sm:rounded-[var(--radius-md)]">
              <Picture src={p.images?.[0]} alt="" sizes="48px" className="size-12 shrink-0 rounded-[var(--radius-sm)]" />
              <span className="pk-row-main">
                <span className="pk-row-title">{p.name}</span>
                <span className="pk-row-sub">
                  {formatMoney(p.price)}
                  {!p.isService && typeof p.stock === "number" ? ` · ${p.stock > 0 ? `${p.stock} in stock` : "Sold out"}` : ""}
                </span>
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}

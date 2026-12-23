"use client";

import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icons } from "@/components/icons";
import { Avatar, Banner, Button, Composer, Dialog, IconButton, Picture, Skeleton, TextArea, showToast, useIsWide } from "@/components/pk";
import { useUpload } from "@/hooks/useUpload";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";

const MAX = 300;

interface Option {
  slug: string;
  name: string;
  id?: string;
}
interface Options {
  categories: Option[];
  markets: Option[];
}

// The choices change rarely; one request per visit is plenty.
let optionsRequest: Promise<Options> | null = null;
function loadOptions() {
  optionsRequest ??= fetch("/api/looking")
    .then((r) => (r.ok ? (r.json() as Promise<Options>) : Promise.reject(new Error("options"))))
    .catch((error) => {
      optionsRequest = null;
      throw error;
    });
  return optionsRequest;
}

/** What the composer edits; also what the post page hands back for "Edit". */
export interface LookingValues {
  text: string;
  category: string;
  market: string;
  budgetMin: string;
  budgetMax: string;
  image: string | null;
}

interface LookingForSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** From an empty search: the words the person searched for. */
  initialText?: string;
  /** Called with the new post's id. */
  onPosted?: (postId: string) => void;
  /** Editing an open post: its id and what it says now. */
  editing?: { postId: string; values: LookingValues };
  onSaved?: () => void;
}

const blank = (text = ""): LookingValues => ({ text, category: "", market: "", budgetMin: "", budgetMax: "", image: null });

/**
 * A buyer's "Looking for" request: what, category, budget, where they can
 * collect, and a photo. It shows in the feed; shops reply with products in
 * chat. A full page on phones (it's a small form, and the keyboard needs the
 * room) and a dialog from 600px.
 */
export function LookingForSheet({ open, onOpenChange, initialText = "", onPosted, editing, onSaved }: LookingForSheetProps) {
  const router = useRouter();
  const wide = useIsWide();
  const user = useAuthStore((s) => s.user);
  const userName = user ? `${user.firstName} ${user.lastName}`.trim() || "You" : "You";
  const [values, setValues] = useState<LookingValues>(() => editing?.values ?? blank(initialText));
  const [options, setOptions] = useState<Options | null>(null);
  const [optionsFailed, setOptionsFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);

  // Opening starts from the post being edited, or from the search words.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setValues(editing?.values ?? { ...blank(initialText), market: values.market });
      setError(null);
    }
  }

  useEffect(() => {
    if (!open || options) return;
    let active = true;
    loadOptions()
      .then((o) => {
        if (!active) return;
        setOptions(o);
        setOptionsFailed(false);
        // New posts start at the buyer's own market, when we know it.
        const home = o.markets.find((m) => m.slug === user?.location || m.id === user?.location);
        if (!editing && home) setValues((v) => (v.market ? v : { ...v, market: home.slug }));
      })
      .catch(() => active && setOptionsFailed(true));
    return () => {
      active = false;
    };
  }, [open, options, editing, user?.location]);

  const set = (change: Partial<LookingValues>) => setValues((v) => ({ ...v, ...change }));

  const submit = async () => {
    if (values.text.trim().length < 5) {
      setError("Say what you're looking for, for example the item, size and colour.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body = JSON.stringify({
        text: values.text,
        category: values.category || null,
        market: values.market || null,
        budgetMin: values.budgetMin || null,
        budgetMax: values.budgetMax || null,
        image: values.image,
      });
      const res = editing
        ? await fetch(`/api/looking/${editing.postId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body })
        : await fetch("/api/looking", { method: "POST", headers: { "Content-Type": "application/json" }, body });
      const data = (await res.json().catch(() => ({}))) as { postId?: string; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn't post. Check your connection and try again.");
        return;
      }
      onOpenChange(false);
      if (editing) {
        showToast("Post updated");
        onSaved?.();
        return;
      }
      const postId = data.postId!;
      setValues(blank());
      showToast("Posted. Shops can reply now.", { action: { label: "See post", onClick: () => router.push(`/post/${postId}`) } });
      onPosted?.(postId);
    } catch {
      setError("Couldn't post. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const title = editing ? "Edit your post" : "What are you looking for?";
  const fields = (
    <LookingFields
      values={values}
      set={set}
      options={options}
      optionsFailed={optionsFailed}
      onRetry={() => setOptionsFailed(false)}
      error={error}
      wide={wide}
    />
  );

  if (wide) {
    return (
      <Dialog
        open={open}
        onOpenChange={onOpenChange}
        title={title}
        wide
        closeButton
        className="max-h-[calc(100dvh-48px)] overflow-y-auto"
        actions={
          <>
            <Button onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button variant="primary" loading={busy} onClick={() => void submit()}>
              {editing ? "Save" : "Post"}
            </Button>
          </>
        }
      >
        {fields}
      </Dialog>
    );
  }

  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange}>
      <BaseDialog.Portal>
        </BaseDialog.Portal>
        <BaseDialog.Popup className="pk-anim-fade fixed inset-0 z-[var(--z-sheet)] flex flex-col overflow-y-auto bg-bg outline-none w-full max-w-full">
          <header className="sticky top-0 z-10 flex h-14 flex-none items-center gap-2 border-b border-line bg-surface px-2">
            <BaseDialog.Close className="pk-iconbtn" aria-label="Close">
              <Icons.close className="pk-ico" aria-hidden />
            </BaseDialog.Close>
            <BaseDialog.Title className="m-0 flex-1 text-title-sm font-semibold text-ink">{editing ? "Edit post" : "Looking for"}</BaseDialog.Title>
            <Button variant="primary" size="sm" loading={busy} onClick={() => void submit()} className="mr-2">
              {editing ? "Save" : "Post"}
            </Button>
          </header>
          <div className="flex flex-col gap-5 px-4 pb-8 pt-4 w-full max-w-full">
            <div className="flex items-center gap-3">
              <Avatar name={userName} src={user?.avatar} size="md" />
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-body font-semibold text-ink">{userName}</span>
                <span className="text-caption text-ink-muted">Shows in the feed · Shops can reply</span>
              </div>
            </div>
            {fields}
          </div>
        </BaseDialog.Popup>
      </BaseDialog.Root>
  );
}

function LookingFields({
  values,
  set,
  options,
  optionsFailed,
  onRetry,
  error,
  wide,
}: {
  values: LookingValues;
  set: (change: Partial<LookingValues>) => void;
  options: Options | null;
  optionsFailed: boolean;
  onRetry: () => void;
  error: string | null;
  wide: boolean;
}) {
  const categoryId = useId();
  return (
    <div className="flex flex-col gap-5 w-full max-w-full">
      <TextArea
        label={wide ? "Describe it" : "What are you looking for?"}
        rows={4}
        maxLength={MAX}
        placeholder="Phone charger, Type-C, fast charging. Original, not a copy."
        value={values.text}
        onChange={(e) => set({ text: e.target.value })}
        // The counter only matters near the limit.
        help={values.text.length > MAX - 60 ? `${values.text.length} of ${MAX} characters` : ""}
        className="w-full max-w-full" />

      {optionsFailed ? (
        <Banner tone="warning" title="Categories and markets didn't load" actions={<Button size="sm" onClick={onRetry}>Try again</Button>}>
          You can still post; shops in every market will see it.
        </Banner>
      ) : (
        <>
          <div className="pk-field">
            <label className="pk-label" htmlFor={categoryId}>
              Category
            </label>
            {options ? (
              <div className="pk-input relative">
                <select
                  id={categoryId}
                  className="appearance-none pr-8 bg-white dark:bg-gray-800 text-black dark:text-white"
                  value={values.category}
                  onChange={(e) => set({ category: e.target.value })}
                >
                  <option value="">Choose a category</option>
                  {options.categories.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pk-ico pointer-events-none absolute right-3 text-ink-muted" aria-hidden />
              </div>
            ) : (
              <Skeleton className="h-12 w-full rounded-[var(--radius-md)]" />
            )}
          </div>
        </>
      )}

      <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend className="pk-label mb-2 p-0">
          Budget<span className="pk-opt"> (optional)</span>
        </legend>
        <div className="flex items-center gap-2">
          <MoneyInput label="Lowest price" value={values.budgetMin} onChange={(v) => set({ budgetMin: v })} />
          <span className="text-body-sm text-ink-muted">to</span>
          <MoneyInput label="Highest price" value={values.budgetMax} onChange={(v) => set({ budgetMax: v })} />
        </div>
      </fieldset>

      {!optionsFailed && (
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="pk-label mb-2 p-0">Where can you collect?</legend>
          {options ? (
            <div className="flex flex-wrap gap-2">
              <MarketChip selected={!values.market} onClick={() => set({ market: "" })}>
                Any market
              </MarketChip>
              {options.markets.map((m) => (
                <MarketChip key={m.slug} selected={values.market === m.slug} onClick={() => set({ market: m.slug })}>
                  {m.name}
                </MarketChip>
              ))}
            </div>
          ) : (
            <div className="flex gap-2">
              <Skeleton className="h-8 w-24 rounded-full" />
              <Skeleton className="h-8 w-28 rounded-full" />
              <Skeleton className="h-8 w-20 rounded-full" />
            </div>
          )}
        </fieldset>
      )}

      <PhotoField image={values.image} onChange={(image) => set({ image })} />

      {error && (
        <p className="pk-help pk-help-error m-0" role="alert">
          <Icons.error className="pk-ico-sm" aria-hidden />
          <span>{error}</span>
        </p>
      )}

      <p className="m-0 text-body-sm text-ink-muted">
        Shops reply with products in chat. Your phone number stays private. The post comes down after 7 days.
      </p>
    </div>
  );
}

function MoneyInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="pk-input min-w-0 flex-1">
      <span className="pk-prefix">K</span>
      <input
        inputMode="numeric"
        aria-label={label}
        value={value}
        // Digits only: "K" is already there, and commas come back when shown.
        onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, "").slice(0, 7))}
      />
    </div>
  );
}

function MarketChip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      // 32px to look at, 44px to tap.
      className="pk-chip pk-chip-outline relative after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-['']"
    >
      {children}
    </button>
  );
}

function PhotoField({ image, onChange }: { image: string | null; onChange: (image: string | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [failed, setFailed] = useState(false);
  const { upload, uploading } = useUpload({ folder: "pakalale/looking", type: "image" });
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setFailed(false);
    const result = await upload(file);
    if (result) onChange(result.url);
    else setFailed(true);
  };
  return (
    <div className="pk-field">
      <span className="pk-label">
        Photo<span className="pk-opt"> (optional)</span>
      </span>
      <input ref={input} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void pick(e.target.files?.[0])} />
      {image ? (
        <div className="relative h-[72px] w-[72px]">
          <Picture src={image} alt="Your photo" className="h-[72px] w-[72px] rounded-[var(--radius-md)]" sizes="72px" />
          <IconButton
            icon={Icons.close}
            label="Remove photo"
            variant="float"
            className="absolute -right-3 -top-3"
            onClick={() => onChange(null)}
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={uploading}
          aria-label="Add a photo"
          className={cn(
            "grid h-[72px] w-[72px] place-items-center rounded-[var(--radius-md)] border border-dashed border-line-strong text-ink-muted hover:bg-fill-hover",
            uploading && "animate-pulse",
          )}
        >
          <Icons.takePhoto className="pk-ico" aria-hidden />
        </button>
      )}
      {failed && (
        <p className="pk-help pk-help-error m-0" role="alert">
          <Icons.error className="pk-ico-sm" aria-hidden />
          <span>The photo didn&rsquo;t upload. Try again.</span>
        </p>
      )}
    </div>
  );
}

/** The composer row on Home: "What are you looking for, Dee?" */
export function LookingForComposer({ name, avatar, onPosted }: { name: string; avatar?: string | null; onPosted: () => void }) {
  const [open, setOpen] = useState(false);
  const firstName = name.split(" ")[0] || name;
  return (
    <>
      <Composer name={name} avatar={avatar} prompt={`What are you looking for, ${firstName}?`} onOpen={() => setOpen(true)} />
      <LookingForSheet open={open} onOpenChange={setOpen} onPosted={() => onPosted()} />
    </>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Camera, Check, Clock3, FileText, Lock, Upload } from "lucide-react";
import { useKept } from "@/lib/pageMemory";
import { scrollPageTo } from "@/lib/appScroll";
import { Icons } from "@/components/icons";
import { Banner, Button, EmptyState, IconButton, RailSection, ShellColumns, Skeleton, VerifiedTick, showToast } from "@/components/pk";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { ShopDesktopBar } from "./ShopHome";
import { SetupList, SetupProgress, useSetup } from "./ShopSetup";
import { useOwnShop } from "./useOwnShop";

type DocKey = "nrcFront" | "nrcBack" | "shopFront" | "ownerInShop" | "papers";
type VerifyState = "not_started" | "editing" | "in_review" | "info_requested" | "rejected" | "verified" | "suspended";

interface View {
  shopId: string;
  state: VerifyState;
  photos: Record<DocKey, { url: string; isPdf: boolean } | null>;
  sentAt: string | null;
  message: string | null;
  legacy: boolean;
}

const REQUIRED: DocKey[] = ["nrcFront", "nrcBack", "shopFront", "ownerInShop"];

/** Through the owner/admin document route: the stored files are private. */
const proxied = (shopId: string, url: string) => `/api/shops/documents?${new URLSearchParams({ shopId, url })}`;

/**
 * Phone photos are often 3 to 8 MB; requests over 4.5 MB never reach the
 * server on Vercel. Shrink to 2000px on the long side as JPEG, which keeps
 * an NRC easy to read.
 */
async function shrink(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/") || file.size < 1_500_000) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob ?? file;
  } catch {
    return file;
  }
}

function PhotoSlot({ view, k, label, busy, onPick }: { view: View; k: DocKey; label: string; busy: boolean; onPick: (k: DocKey, f: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const photo = view.photos[k];
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        className={cn(
          "relative grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-[var(--radius-md)] text-body-sm text-ink-muted",
          photo ? "bg-fill-muted" : "border border-dashed border-line-strong bg-surface hover:bg-fill-hover",
        )}
        aria-label={photo ? `${label}: added. Tap to take it again` : `${label}: take photo`}
      >
        {busy ? (
          <Skeleton className="absolute inset-0" />
        ) : photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={proxied(view.shopId, photo.url)} alt="" className="size-full object-cover" />
        ) : (
          <span className="flex flex-col items-center gap-2">
            <Camera className="pk-ico" aria-hidden />
            Take photo
          </span>
        )}
        {photo && !busy && (
          <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-caption font-medium text-success">
            <Check className="size-3.5" aria-hidden />
            Added
          </span>
        )}
      </button>
      <span className="text-body-sm text-ink">{label}</span>
      <input
        ref={input}
        type="file"
        accept="image/*"
        
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onPick(k, f);
        }}
      />
    </div>
  );
}

function UploadForm({ view, onView, info }: { view: View; onView: (v: View) => void; info: ReactNode }) {
  const router = useRouter();
  const [busy, setBusy] = useState<DocKey | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const papersInput = useRef<HTMLInputElement>(null);

  const pick = async (k: DocKey, f: File) => {
    setBusy(k);
    setError(null);
    const body = new FormData();
    body.set("key", k);
    const blob = await shrink(f);
    body.set("file", blob, f.name || `${k}.jpg`);
    const r = await fetch("/api/shop/verification", { method: "POST", body }).catch(() => null);
    const d = (await r?.json().catch(() => null)) as (View & { error?: string }) | null;
    setBusy(null);
    if (r?.ok && d) onView(d);
    else setError(d?.error ?? "That photo didn't save. Check your connection and try again.");
  };

  const removePapers = async () => {
    const r = await fetch("/api/shop/verification?key=papers", { method: "DELETE" }).catch(() => null);
    const d = (await r?.json().catch(() => null)) as View | null;
    if (r?.ok && d) onView(d);
  };

  const send = async () => {
    setSending(true);
    setError(null);
    const r = await fetch("/api/shop/verification/submit", { method: "POST" }).catch(() => null);
    const d = (await r?.json().catch(() => null)) as (View & { error?: string }) | null;
    setSending(false);
    if (r?.ok && d) {
      onView(d);
      scrollPageTo(0);
      showToast("Sent. We'll let you know when we've checked.");
    } else setError(d?.error ?? "Couldn't send. Check your connection and try again.");
  };

  const missing = REQUIRED.filter((k) => !view.photos[k]).length;
  const papers = view.photos.papers;
  const sendButton = (
    <Button variant="primary" block onClick={() => void send()} disabled={missing > 0 || busy !== null || sending} loading={sending}>
      Send for checking
    </Button>
  );

  return (
    <>
      <div className="flex flex-col gap-5 lg:rounded-[var(--radius-lg)] lg:border lg:border-line lg:bg-surface lg:p-6">
        <p className="m-0 text-body-sm text-ink-muted">We check that a real person runs this shop at this market. We&rsquo;ll send you a notification when we&rsquo;ve checked.</p>
        {info}
        <section className="flex flex-col gap-2" aria-labelledby="nrc-title">
          <h2 id="nrc-title" className="m-0 text-body font-semibold text-ink">
            Your NRC
          </h2>
          <div className="grid grid-cols-2 gap-2 lg:max-w-[480px] lg:gap-3">
            <PhotoSlot view={view} k="nrcFront" label="Front" busy={busy === "nrcFront"} onPick={pick} />
            <PhotoSlot view={view} k="nrcBack" label="Back" busy={busy === "nrcBack"} onPick={pick} />
          </div>
          <p className="m-0 text-caption text-ink-muted">All 4 corners in view, no glare, words easy to read.</p>
        </section>
        <section className="flex flex-col gap-2" aria-labelledby="shop-title">
          <h2 id="shop-title" className="m-0 text-body font-semibold text-ink">
            Your shop
          </h2>
          <div className="grid grid-cols-2 gap-2 lg:max-w-[480px] lg:gap-3">
            <PhotoSlot view={view} k="shopFront" label="Shop front with your sign" busy={busy === "shopFront"} onPick={pick} />
            <PhotoSlot view={view} k="ownerInShop" label="You inside the shop" busy={busy === "ownerInShop"} onPick={pick} />
          </div>
        </section>
        <section className="flex flex-col gap-2" aria-labelledby="papers-title">
          <h2 id="papers-title" className="m-0 text-body font-semibold text-ink">
            Business papers <span className="font-normal text-ink-muted">(optional)</span>
          </h2>
          <div className="flex items-center gap-3 rounded-[var(--radius-md)] border border-line-strong p-3">
            <button type="button" onClick={() => papersInput.current?.click()} disabled={busy === "papers"} className="flex min-w-0 flex-1 items-center gap-3 text-left">
              {papers ? <FileText className="pk-ico flex-none text-success" aria-hidden /> : <Upload className="pk-ico flex-none text-ink" aria-hidden />}
              <span className="flex min-w-0 flex-col">
                <span className="text-body font-medium text-ink">PACRA certificate or council licence</span>
                <span className="text-caption text-ink-muted">{busy === "papers" ? "Uploading…" : papers ? "Added. Tap to change it" : "PDF or photo"}</span>
              </span>
            </button>
            {papers && (
              <Button size="sm" variant="ghost" onClick={() => void removePapers()}>
                Remove
              </Button>
            )}
            <input
              ref={papersInput}
              type="file"
              accept="image/*,application/pdf"
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void pick("papers", f);
              }}
            />
          </div>
        </section>
        <p className="m-0 flex items-start gap-2 text-caption text-ink-muted">
          <Lock className="mt-0.5 size-3.5 flex-none" aria-hidden />
          Only you and the Pakalale team can open these. Buyers never see them.
        </p>
        {error && <Banner tone="danger" title={error} />}
      </div>

      {/* Desktop actions under the card; photos save as they're added, so later just leaves. */}
      <div className="hidden items-center justify-end gap-3 lg:flex">
        {missing > 0 && <span className="text-body-sm text-ink-muted">Add {missing} more {missing === 1 ? "photo" : "photos"} to send</span>}
        <Button
          onClick={() => {
            showToast("Saved. Come back any time to finish.");
            router.push("/shop/my-shop");
          }}
        >
          Save for later
        </Button>
        <div className="w-[200px]">{sendButton}</div>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-[var(--z-nav)] flex flex-col gap-1.5 border-t border-line bg-surface px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 lg:hidden">
        {sendButton}
        <span className="text-center text-caption text-ink-muted">{missing > 0 ? `Add ${missing} more ${missing === 1 ? "photo" : "photos"} to send` : "Photos save as you add them"}</span>
      </div>
    </>
  );
}

function Status({ icon, tone, title, children }: { icon: ReactNode; tone: "info" | "danger" | "success"; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 pt-4 text-center">
      <span className={cn("grid size-14 place-items-center rounded-full", tone === "info" ? "bg-info-soft text-info" : tone === "danger" ? "bg-danger-soft text-danger" : "bg-success-soft text-success")}>{icon}</span>
      <h2 className="m-0 mt-2 text-title text-ink">{title}</h2>
      <div className="m-0 max-w-[420px] text-body text-ink-muted">{children}</div>
    </div>
  );
}

function Checking({ view }: { view: View }) {
  const steps = [
    { title: "Photos sent", sub: view.sentAt ? formatDateTime(view.sentAt) : null, state: "done" },
    { title: "Being checked", sub: "By the Pakalale team", state: "now" },
    { title: "Blue tick on your shop", sub: null, state: "next" },
  ] as const;
  return (
    <div className="flex flex-col gap-4">
      <Status icon={<Clock3 className="pk-ico" aria-hidden />} tone="info" title="We're checking your shop">
        {view.sentAt ? `You sent your photos on ${formatDateTime(view.sentAt).split(",")[0]}. ` : ""}We&rsquo;ll send you a notification when we&rsquo;ve checked.
      </Status>
      <ol className="m-0 flex list-none flex-col rounded-[var(--radius-lg)] border border-line bg-surface p-4">
        {steps.map((s, i) => (
          <li key={s.title} className="flex gap-3">
            <span className="flex flex-col items-center">
              <span
                className={cn(
                  "mt-0.5 grid size-4 flex-none place-items-center rounded-full",
                  s.state === "done" ? "bg-success" : s.state === "now" ? "border-2 border-[var(--brand)] bg-surface" : "border-2 border-line-strong",
                )}
                aria-hidden
              >
                {s.state === "now" && <span className="size-1.5 rounded-full bg-[var(--brand)]" />}
              </span>
              {i < steps.length - 1 && <span className={cn("my-1 w-0.5 flex-1", s.state === "done" ? "bg-success" : "bg-line")} aria-hidden />}
            </span>
            <span className={cn("flex flex-col", i < steps.length - 1 && "pb-4")}>
              <span className={`text-body ${s.state === "next" ? "text-ink-muted" : "font-medium text-ink"}`}>
                {s.title}
                <span className="sr-only">{s.state === "done" ? ", done" : s.state === "now" ? ", now" : ", next"}</span>
              </span>
              {s.sub && <span className="text-caption text-ink-muted">{s.sub}</span>}
            </span>
          </li>
        ))}
      </ol>
      <Banner tone="info" title="You can keep selling while we check." />
    </div>
  );
}

/** Verify your shop (Phase 5f): send the photos, then see where the check is. */
export function ShopVerify() {
  const user = useAuthStore((s) => s.user);
  const shop = useOwnShop(user?.id);
  const setup = useSetup();
  const [view, setView] = useKept<View | null>("shop-verify", null);
  const [state, setState] = useState<"loading" | "ready" | "error" | "none">(view ? "ready" : "loading");
  const [attempt, setAttempt] = useState(0);
  const [redoing, setRedoing] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/shop/verification", { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 404) return "none" as const;
        if (!r.ok) throw new Error("verification");
        return (await r.json()) as View;
      })
      .then((d) => {
        if (!active) return;
        if (d === "none") return setState("none");
        setView(d);
        setState("ready");
      })
      .catch(() => active && setState((s) => (s === "ready" ? s : "error")));
    return () => {
      active = false;
    };
  }, [attempt, setView]);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const { reload: reloadSetup } = setup;
  const onView = useCallback(
    (v: View) => {
      setView(v);
      if (v.state === "in_review") {
        setRedoing(false);
        reloadSetup();
      }
    },
    [reloadSetup, setView],
  );

  const uploading = view && (view.state === "not_started" || view.state === "editing" || view.state === "info_requested" || (view.state === "rejected" && redoing));
  const title = uploading ? "Verify your shop" : "Verification";

  let body;
  if (state === "none") {
    body = (
      <EmptyState icon={Icons.shop} title="Open your shop" action={<Button variant="primary" href="/shop/open">Open my shop</Button>}>
        Set up your shop first, then verify it.
      </EmptyState>
    );
  } else if (state === "error") {
    body = (
      <Banner tone="danger" title="This didn't load" actions={<Button size="sm" onClick={() => { setState("loading"); reload(); }}>Try again</Button>}>
        Check your connection, then try again.
      </Banner>
    );
  } else if (!view) {
    body = (
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-6 w-3/4 rounded-full" />
        <div className="grid grid-cols-2 gap-2">
          <Skeleton className="aspect-[4/3] rounded-[var(--radius-md)]" />
          <Skeleton className="aspect-[4/3] rounded-[var(--radius-md)]" />
        </div>
        <Skeleton className="h-[220px] rounded-[var(--radius-md)]" />
      </div>
    );
  } else if (uploading) {
    const info =
      view.state === "info_requested" && view.message ? (
        <Banner tone="warning" title="We need a little more from you">
          {view.message}
        </Banner>
      ) : view.state === "rejected" && view.message ? (
        <Banner tone="danger" title="What to fix">
          {view.message}
        </Banner>
      ) : null;
    body = <UploadForm view={view} onView={onView} info={info} />;
  } else if (view.state === "in_review") {
    body = <Checking view={view} />;
  } else if (view.state === "rejected") {
    body = (
      <div className="flex flex-col gap-4">
        <Status icon={<AlertCircle className="pk-ico" aria-hidden />} tone="danger" title="We need new photos">
          {view.message ?? "Some photos weren't clear enough to check."}
        </Status>
        <div className="mx-auto w-full max-w-[420px]">
          <Button variant="primary" icon={Camera} block onClick={() => setRedoing(true)}>
            Send new photos
          </Button>
        </div>
      </div>
    );
  } else if (view.state === "verified") {
    body = (
      <div className="flex flex-col gap-4">
        <Status icon={<VerifiedTick className="size-7" />} tone="success" title="Your shop is verified">
          Buyers see the blue tick next to {shop?.name ?? "your shop"}.
        </Status>
        <div className="mx-auto">
          <Button href="/shop/my-shop">Back to My shop</Button>
        </div>
      </div>
    );
  } else {
    body = (
      <Status icon={<AlertCircle className="pk-ico" aria-hidden />} tone="danger" title="Your shop is suspended">
        {view.message ?? "Buyers can't see your shop right now."}
      </Status>
    );
  }

  const rail =
    setup.data && setup.data.steps.some((s) => !s.done) ? (
      <RailSection title="Finish setting up">
        <SetupProgress done={setup.data.steps.filter((s) => s.done).length} total={setup.data.steps.length} />
        <SetupList steps={setup.data.steps} compact />
      </RailSection>
    ) : undefined;
  const stepIndex = setup.data ? setup.data.steps.findIndex((s) => s.key === "verify") + 1 : 0;

  return (
    <>
      <header className="pk-topbar pk-topbar-back pk-shell-mobile-only">
        <IconButton icon={Icons.back} label="Back" href={uploading ? "/shop/setup" : "/shop/my-shop"} />
        <h1 className="pk-topbar-title">{title}</h1>
      </header>
      <ShopDesktopBar shop={shop} />
      <ShellColumns className="lg:pt-6" rail={rail}>
        <div className={cn("flex flex-col gap-4 px-4 pt-3 lg:px-0 lg:pt-0", uploading ? "pb-36 lg:pb-10" : "pb-10")}>
          <div className="hidden flex-col gap-1 lg:flex">
            <h1 className="m-0 text-headline text-ink">{title}</h1>
            {uploading && stepIndex > 0 && setup.data && (
              <p className="m-0 text-body-sm text-ink-muted">
                Step {stepIndex} of {setup.data.steps.length} in setting up
              </p>
            )}
          </div>
          {body}
        </div>
      </ShellColumns>
    </>
  );
}

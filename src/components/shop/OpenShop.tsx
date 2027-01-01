"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Camera, Check, ChevronRight, X } from "lucide-react";
import { deviceWord } from "@/lib/deviceWord";
import { scrollPageTo } from "@/lib/appScroll";
import { Button, EmptyState, IconButton, LogoSlot, PhoneField, SelectField, Skeleton, Switch, TextArea, TextField, detectNetwork } from "@/components/pk";
import { Icons } from "@/components/icons";
import Logo from "@/components/brand/Logo";
import { FormAlert } from "@/components/auth/AuthFrame";
import { useAuthStore } from "@/store/authStore";
import { useUpload } from "@/hooks/useUpload";
import { cn } from "@/lib/utils";
import type { Pin } from "./PinPicker";

const PinPicker = dynamic(() => import("./PinPicker"), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full rounded-none" />,
});

type Step = 1 | 2 | 3;
type Mobile = "AirtelMoney" | "MtnMomo" | "ZamtelKwacha";
interface MobileDraft {
  on: boolean;
  number: string;
  accountName: string;
}
interface Draft {
  name: string;
  specialties: string[];
  description: string;
  logoUrl: string;
  marketId: string;
  stall: string;
  directions: string;
  pin: Pin | null;
  cash: boolean;
  mobile: Record<Mobile, MobileDraft>;
}
interface Market {
  id: string;
  name: string;
  lat: number | null;
  lng: number | null;
}
interface Context {
  hasShop: boolean;
  canOpen: boolean;
  name: string;
  phone: string;
  categories: string[];
}

const MOBILE: { key: Mobile; label: string; logo: string; network: "airtel" | "mtn" | "zamtel" }[] = [
  { key: "AirtelMoney", label: "Airtel Money", logo: "Airtel", network: "airtel" },
  { key: "MtnMomo", label: "MTN MoMo", logo: "MTN", network: "mtn" },
  { key: "ZamtelKwacha", label: "Zamtel Kwacha", logo: "Zamtel", network: "zamtel" },
];
const STEPS: { title: string; hint: string }[] = [
  { title: "Your shop", hint: "Name, what you sell" },
  { title: "Location", hint: "Market, stall, map pin" },
  { title: "Payments", hint: "Cash and mobile money" },
];
// Lusaka's centre, for a market with no coordinates yet.
const FALLBACK_CENTER: Pin = { lat: -15.4167, lng: 28.2833 };

const emptyDraft = (): Draft => ({
  name: "",
  specialties: [],
  description: "",
  logoUrl: "",
  marketId: "",
  stall: "",
  directions: "",
  pin: null,
  cash: true,
  mobile: {
    AirtelMoney: { on: false, number: "", accountName: "" },
    MtnMomo: { on: false, number: "", accountName: "" },
    ZamtelKwacha: { on: false, number: "", accountName: "" },
  },
});

// Kept on this device until the shop opens, so leaving halfway loses nothing.
const draftKey = (userId: string) => `pakalale-open-shop:${userId}`;
function readDraft(userId: string | undefined): Draft {
  if (!userId || typeof window === "undefined") return emptyDraft();
  try {
    const saved = JSON.parse(localStorage.getItem(draftKey(userId)) || "null");
    return saved ? { ...emptyDraft(), ...saved, mobile: { ...emptyDraft().mobile, ...saved.mobile } } : emptyDraft();
  } catch {
    return emptyDraft();
  }
}

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

function Progress({ step }: { step: Step }) {
  return (
    <div className="px-4 pb-3 pt-3 lg:hidden">
      <div className="flex items-center justify-between text-caption text-ink-muted">
        <span>Step {step} of 3</span>
        <span>{STEPS[step - 1].title}</span>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1" aria-hidden>
        {[1, 2, 3].map((n) => (
          <span key={n} className={cn("h-1 rounded-full", n <= step ? "bg-[var(--ink-brand)]" : "bg-fill-muted")} />
        ))}
      </div>
    </div>
  );
}

function Stepper({ step }: { step: Step }) {
  return (
    <ol className="m-0 flex list-none flex-col gap-5 rounded-[var(--radius-lg)] border border-line bg-surface p-5" aria-label="Steps">
      {STEPS.map((s, i) => {
        const n = (i + 1) as Step;
        const done = n < step;
        const current = n === step;
        return (
          <li key={s.title} className="flex items-start gap-3" aria-current={current ? "step" : undefined}>
            <span
              className={cn(
                "flex h-7 w-7 flex-none items-center justify-center rounded-full text-label-sm",
                done ? "bg-success text-white" : current ? "bg-[var(--ink-brand)] text-white" : "border border-line-strong text-ink-muted"
              )}
            >
              {done ? <Check className="h-4 w-4" aria-hidden /> : n}
            </span>
            <span className="flex flex-col">
              <span className="text-body font-medium text-ink">{s.title}</span>
              <span className="text-caption text-ink-muted">{s.hint}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Section({ title, intro, children }: { title?: string; intro?: string; children: ReactNode }) {
  return (
    <>
      {title && <h1 className="m-0 hidden text-title text-ink lg:block">{title}</h1>}
      {intro && <p className="mb-0 mt-1 hidden text-body text-ink-muted lg:block">{intro}</p>}
      <div className="flex flex-col gap-5 lg:mt-6 lg:rounded-[var(--radius-lg)] lg:border lg:border-line lg:bg-surface lg:p-6">{children}</div>
    </>
  );
}

export function OpenShop() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const [ctx, setCtx] = useState<Context | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [markets, setMarkets] = useState<Market[] | null>(null);
  const [draft, setDraft] = useState<Draft>(() => readDraft(user?.id));
  const [step, setStep] = useState<Step>(1);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState<{ name: string; market: string } | null>(null);
  const [flyTo, setFlyTo] = useState<{ at: Pin; key: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [namesShown, setNamesShown] = useState<Partial<Record<Mobile, boolean>>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const { upload, uploading } = useUpload({ folder: "pakalale/shops", type: "image" });

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    Promise.all([fetch("/api/shop/open").then((r) => (r.ok ? r.json() : Promise.reject())), fetch("/api/discover/markets").then((r) => r.json())])
      .then(([c, m]) => {
        if (!live) return;
        setCtx(c);
        const list: Market[] = (Array.isArray(m.markets) ? m.markets : []).map((x: Market) => ({ id: x.id, name: x.name, lat: x.lat, lng: x.lng }));
        setMarkets(list.sort((a, b) => a.name.localeCompare(b.name)));
      })
      .catch(() => live && setLoadError(true));
    return () => {
      live = false;
    };
  }, [attempt]);
  const load = () => {
    setLoadError(false);
    setAttempt((n) => n + 1);
  };

  useEffect(() => {
    if (!user?.id || opened) return;
    try {
      localStorage.setItem(draftKey(user.id), JSON.stringify(draft));
    } catch {
      /* storage full or blocked: the steps still work, just not saved */
    }
  }, [draft, user?.id, opened]);

  const set = (change: Partial<Draft>) => setDraft((d) => ({ ...d, ...change }));
  const setMobile = (key: Mobile, change: Partial<MobileDraft>) => setDraft((d) => ({ ...d, mobile: { ...d.mobile, [key]: { ...d.mobile[key], ...change } } }));
  const onPin = useCallback((pin: Pin) => setDraft((d) => ({ ...d, pin })), []);

  const market = markets?.find((m) => m.id === draft.marketId) ?? null;
  const center: Pin = draft.pin ?? (market?.lat != null && market?.lng != null ? { lat: market.lat, lng: market.lng } : FALLBACK_CENTER);

  const goTo = (n: Step) => {
    setErrors({});
    setProblem(null);
    setStep(n);
    top.current?.scrollIntoView({ block: "start" });
    scrollPageTo(0);
  };

  const check = (n: Step) => {
    const found: Record<string, string> = {};
    if (n === 1) {
      if (draft.name.trim().length < 2) found.name = "Give your shop a name";
      if (!draft.specialties[0]) found.specialty = "Pick what you sell";
    }
    if (n === 2) {
      if (!draft.marketId) found.market = "Pick your market";
      if (!draft.stall.trim()) found.stall = "Add your stall or shop number";
    }
    if (n === 3) {
      const anyOn = draft.cash || MOBILE.some((m) => draft.mobile[m.key].on);
      if (!anyOn) found.payments = "Turn on at least one way to pay";
      for (const m of MOBILE) {
        const d = draft.mobile[m.key];
        if (d.on && !/^(260)?0?[79]\d{8}$/.test(d.number.replace(/\D/g, ""))) found[m.key] = "Check the number: 9 digits after +260";
      }
    }
    setErrors(found);
    return Object.keys(found).length === 0;
  };

  const next = () => {
    if (!check(step)) return;
    if (step < 3) goTo((step + 1) as Step);
    else void submit();
  };

  const submit = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch("/api/shop/open", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: draft.name,
          specialties: draft.specialties.filter(Boolean),
          description: draft.description,
          logoUrl: draft.logoUrl || undefined,
          marketId: draft.marketId,
          stall: draft.stall,
          directions: draft.directions,
          lat: draft.pin?.lat,
          lng: draft.pin?.lng,
          payments: [
            ...(draft.cash ? [{ method: "Cash" }] : []),
            ...MOBILE.filter((m) => draft.mobile[m.key].on).map((m) => ({
              method: m.key,
              number: draft.mobile[m.key].number,
              accountName: draft.mobile[m.key].accountName || ctx?.name,
            })),
          ],
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (result.code === "HAS_SHOP") {
          router.replace("/shop/my-shop");
          return;
        }
        setProblem(result.error || "We couldn't open your shop. Try again.");
        return;
      }
      if (user?.id) localStorage.removeItem(draftKey(user.id));
      setOpened({ name: result.shop.name, market: result.shop.market });
      scrollPageTo(0);
    } catch {
      setProblem("No connection. Your details are saved here; try again when you're back online.");
    } finally {
      setBusy(false);
    }
  };

  const saveForLater = () => {
    toast.success(`Saved on this ${deviceWord()}. Open your shop from here any time.`);
    router.push("/shop/feed");
  };

  const pickLogo = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setErrors((e) => ({ ...e, logo: "Use a photo (JPG, PNG or WebP)" }));
      return;
    }
    const result = await upload(file);
    if (result?.url) {
      set({ logoUrl: result.url });
      setErrors(({ logo: _gone, ...rest }) => (void _gone, rest));
    } else setErrors((e) => ({ ...e, logo: "The logo didn't upload. Try again." }));
  };

  const locate = () => {
    if (!navigator.geolocation) return toast.error(`This ${deviceWord()} can't share its location`);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        setFlyTo({ at: { lat: Number(coords.latitude.toFixed(6)), lng: Number(coords.longitude.toFixed(6)) }, key: Date.now() });
      },
      () => {
        setLocating(false);
        toast.error("Location is off. Move the map by hand instead.");
      },
      { enableHighAccuracy: true, timeout: 10_000 }
    );
  };

  /* ---------- states before the form ---------- */
  if (loadError) {
    return (
      <Shell onSave={null} step={null}>
        <EmptyState icon={Icons.error} title="This page didn't load" action={<Button variant="primary" onClick={load}>Try again</Button>}>
          Check your internet and try again.
        </EmptyState>
      </Shell>
    );
  }
  if (!ctx || !markets) {
    return (
      <Shell onSave={null} step={null}>
        <div className="flex flex-col gap-4 p-4 lg:p-0" aria-busy="true" aria-label="Loading">
          <Skeleton className="h-16 w-16" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </Shell>
    );
  }
  if (opened) return <Opened name={opened.name} market={opened.market} />;
  if (ctx.hasShop) {
    return (
      <Shell onSave={null} step={null}>
        <EmptyState icon={Icons.shop} title="Your shop is already open" action={<Button variant="primary" href="/shop/my-shop">Go to my shop</Button>}>
          One account runs one shop.
        </EmptyState>
      </Shell>
    );
  }
  if (!ctx.canOpen) {
    return (
      <Shell onSave={null} step={null}>
        <EmptyState icon={Icons.shop} title="Opening a shop needs a seller account" action={<Button variant="secondary" href="/">Back to the market</Button>}>
          Only seller accounts can open a shop. Sign up as a seller to open one.
        </EmptyState>
      </Shell>
    );
  }

  const specialtyOptions = (taken: string[], own: string) =>
    ctx.categories.filter((c) => c === own || !taken.includes(c)).map((c) => ({ value: c, label: c }));

  return (
    <Shell
      step={step}
      onSave={saveForLater}
      onBack={step > 1 ? () => goTo((step - 1) as Step) : saveForLater}
      footer={
        <div className="flex gap-3">
          {step > 1 && (
            <Button variant="secondary" size="lg" className="flex-1 lg:flex-none" onClick={() => goTo((step - 1) as Step)}>
              Back
            </Button>
          )}
          <Button variant="primary" size="lg" className={cn("flex-[2] lg:ml-auto lg:flex-none", step === 1 && "flex-1")} loading={busy} onClick={next}>
            {step === 1 ? "Next: location" : step === 2 ? "Next: payments" : "Open my shop"}
          </Button>
        </div>
      }
    >
      <div ref={top} className="scroll-mt-28" />
      {problem && <FormAlert title={problem} />}

      {step === 1 && (
        <Section title="Tell buyers about your shop" intro="You can change all of this later.">
          <div className="pk-field">
            <span className="pk-label">
              Shop logo<span className="pk-opt"> (optional)</span>
            </span>
            <div className="flex items-center gap-4">
              {draft.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- a Cloudinary upload the person just picked
                <img src={draft.logoUrl} alt="Your logo" className="h-16 w-16 rounded-[var(--radius-md)] object-cover" />
              ) : (
                <span className="flex h-16 w-16 items-center justify-center rounded-[var(--radius-md)] bg-[#002583] text-title-sm font-bold text-white" aria-hidden>
                  {draft.name.trim() ? initials(draft.name) : <Icons.shop className="h-7 w-7" />}
                </span>
              )}
              <Button variant="secondary" size="sm" icon={Camera} loading={uploading} onClick={() => fileRef.current?.click()}>
                {draft.logoUrl ? "Change logo" : "Add a logo"}
              </Button>
              <input ref={fileRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void pickLogo(e.target.files?.[0])} />
            </div>
            {errors.logo && <p className="pk-help pk-help-error m-0" role="alert">{errors.logo}</p>}
          </div>
          <TextField label="Shop name" value={draft.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} help="This is how buyers find you. You can change it later." error={errors.name} />
          <div className="flex flex-col gap-3">
            {[0, 1, 2].slice(0, Math.max(1, draft.specialties.length)).map((i) => (
              <div key={i} className="flex items-end gap-2">
                <SelectField
                  className="min-w-0 flex-1"
                  label={i === 0 ? "What do you sell?" : "And also"}
                  value={draft.specialties[i] ?? ""}
                  placeholder="Choose one"
                  options={specialtyOptions(draft.specialties, draft.specialties[i] ?? "")}
                  onChange={(e) => {
                    const list = [...draft.specialties];
                    list[i] = e.target.value;
                    set({ specialties: list.filter((v, j) => v || j === 0) });
                  }}
                  help={i === 0 ? "Pick the closest one. Shops can be in up to 3." : undefined}
                  error={i === 0 ? errors.specialty : undefined}
                />
                {i > 0 && (
                  <IconButton icon={X} label="Remove" className="mb-0.5" onClick={() => set({ specialties: draft.specialties.filter((_, j) => j !== i) })} />
                )}
              </div>
            ))}
            {draft.specialties.length < 3 && draft.specialties[0] && draft.specialties.every(Boolean) && (
              <button type="button" className="min-h-11 self-start text-body-sm font-semibold text-ink-brand underline underline-offset-2" onClick={() => set({ specialties: [...draft.specialties, ""] })}>
                Add another
              </button>
            )}
          </div>
          <TextArea label="About your shop" optional rows={3} maxLength={500} value={draft.description} onChange={(e) => set({ description: e.target.value })} />
        </Section>
      )}

      {step === 2 && (
        <Section title="Where is your shop?" intro="Buyers use this to find you and get directions.">
          <SelectField
            label="Market"
            value={draft.marketId}
            placeholder="Choose your market"
            options={markets.map((m) => ({ value: m.id, label: m.name }))}
            onChange={(e) => {
              const m = markets.find((x) => x.id === e.target.value);
              // A new market moves the map there; the old pin no longer fits.
              set({ marketId: e.target.value, pin: null });
              if (m?.lat != null && m?.lng != null) setFlyTo({ at: { lat: m.lat, lng: m.lng }, key: Date.now() });
            }}
            error={errors.market}
          />
          <TextField label="Stall or shop number" value={draft.stall} maxLength={40} onChange={(e) => set({ stall: e.target.value })} help="Buyers use this to find you inside the market." error={errors.stall} />
          <div className="pk-field">
            <span className="pk-label">
              Pin on the map<span className="pk-opt"> (optional)</span>
            </span>
            <div className="relative h-[200px] overflow-hidden rounded-[var(--radius-md)] border border-line lg:h-[240px]">
              <PinPicker
                key={draft.marketId || "none"}
                center={center}
                flyTo={flyTo}
                onMove={onPin}
                label={draft.pin ? [draft.stall.trim(), market?.name].filter(Boolean).join(", ") || undefined : undefined}
              />
              <IconButton icon={Icons.myLocation} label="Use my location" variant="float" className="absolute right-3 top-3 z-[600]" onClick={locate} disabled={locating} />
            </div>
            <p className="pk-help m-0">
              {draft.pin ? "Pin placed. Buyers get directions to this spot." : "Drag the map so the pin sits on your stall. Buyers get directions to this spot."}
            </p>
          </div>
          <TextField label="How to find you" optional value={draft.directions} maxLength={120} onChange={(e) => set({ directions: e.target.value })} placeholder="Second row from the main gate" />
        </Section>
      )}

      {step === 3 && (
        <>
          <h1 className="m-0 text-title-sm text-ink lg:text-title">How can buyers pay you?</h1>
          <p className="mb-4 mt-1 text-body text-ink-muted lg:mb-0">Buyers pay you when they collect. Pakalale doesn&apos;t hold or take any money.</p>
          <div className="lg:mt-6">
            {errors.payments && <FormAlert title={errors.payments} />}
            <div className="flex flex-col rounded-[var(--radius-lg)] border border-line bg-surface px-4">
              <div className="flex min-h-14 items-center gap-3 py-2">
                <Icons.cash className="h-6 w-6 flex-none text-ink-muted" aria-hidden />
                <Switch label="Cash" checked={draft.cash} onChange={(e) => set({ cash: e.target.checked })} />
              </div>
              {MOBILE.map((m) => {
                const d = draft.mobile[m.key];
                return (
                  <div key={m.key} className="flex flex-col border-t border-line py-2">
                    <div className="flex min-h-12 items-center gap-3">
                      <LogoSlot name={m.logo} size="sm" />
                      <Switch
                        label={m.label}
                        checked={d.on}
                        onChange={(e) => {
                          const on = e.target.checked;
                          // Start from the account's own number when it's on this network.
                          const prefill = on && !d.number && ctx.phone && detectNetwork(ctx.phone) === m.network ? ctx.phone.replace(/^\+?260/, "") : d.number;
                          setMobile(m.key, { on, number: prefill });
                        }}
                      />
                    </div>
                    {d.on && (
                      <div className="flex flex-col gap-1 pb-2 pt-1">
                        <PhoneField label="Number buyers pay to" value={d.number} onChange={(e) => setMobile(m.key, { number: e.target.value })} error={errors[m.key]} />
                        {namesShown[m.key] ? (
                          <TextField label="Name on it" value={d.accountName || ctx.name} maxLength={120} onChange={(e) => setMobile(m.key, { accountName: e.target.value })} help="As it shows when someone sends money." />
                        ) : (
                          <p className="m-0 text-caption text-ink-muted">
                            Name on it: {d.accountName || ctx.name}{" "}
                            <button type="button" className="min-h-11 font-semibold text-ink-brand underline underline-offset-2" onClick={() => setNamesShown((s) => ({ ...s, [m.key]: true }))}>
                              Change
                            </button>
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="mb-0 mt-3 text-caption text-ink-muted">You can set opening hours after your shop opens.</p>
          </div>
        </>
      )}
    </Shell>
  );
}

/** Phone: top bar with back, progress, pinned buttons. Desktop: its own header, steps on the left. */
function Shell({
  step,
  onSave,
  onBack,
  footer,
  children,
}: {
  step: Step | null;
  onSave: (() => void) | null;
  onBack?: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const router = useRouter();
  return (
    <div className="min-h-dvh bg-bg text-ink">
      <header className="sticky top-0 z-[var(--z-nav)] border-b border-line bg-surface lg:hidden">
        <div className="flex h-14 items-center gap-1 px-1">
          <IconButton icon={Icons.back} label="Back" onClick={onBack ?? (() => router.push("/shop/feed"))} />
          <h1 className="m-0 text-title-sm text-ink">Open your shop</h1>
        </div>
        {step && <Progress step={step} />}
      </header>
      <header className="hidden h-16 items-center justify-between border-b border-line bg-surface px-6 lg:flex">
        <div className="flex items-center gap-4">
          <Link href="/" aria-label="Pakalale home">
            <Logo height={32} />
          </Link>
          <span className="text-title-sm text-ink">Open your shop</span>
        </div>
        {onSave && (
          <Button variant="ghost" onClick={onSave} className="text-ink-brand">
            Save and finish later
          </Button>
        )}
      </header>

      <div className={cn("mx-auto w-full max-w-[960px] lg:px-6 lg:py-10", step && "lg:grid lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-10")}>
        {step && (
          <aside className="hidden lg:block">
            <Stepper step={step} />
          </aside>
        )}
        <main className={cn("px-4 pt-4 lg:px-0 lg:pt-0", footer ? "pb-32 lg:pb-10" : "pb-10")}>
          {children}
          {footer && <div className="mt-6 hidden lg:block">{footer}</div>}
        </main>
      </div>

      {footer && (
        <div className="fixed inset-x-0 bottom-0 z-[var(--z-nav)] border-t border-line bg-surface px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 lg:hidden">
          {footer}
        </div>
      )}
    </div>
  );
}

function Opened({ name, market }: { name: string; market: string }) {
  const nextSteps = [
    { icon: Icons.products, title: "Add 3 products", text: "Buyers can order once your products are up.", href: "/shop/products/new" },
    { icon: Icons.verified, title: "Verify your shop", text: "Get the blue tick next to your shop's name.", href: "/shop/verify" },
    { icon: Icons.promo, title: "Make your first post", text: "Tell nearby buyers you're open.", href: "/shop?post=post" },
  ];
  return (
    <div className="min-h-dvh bg-bg text-ink">
      <header className="sticky top-0 z-[var(--z-nav)] flex h-14 items-center border-b border-line bg-surface px-1 lg:hidden">
        <IconButton icon={Icons.close} label="Close" href="/shop/my-shop" />
      </header>
      <main className="mx-auto flex w-full max-w-[480px] flex-col items-center px-4 pb-40 pt-6 text-center lg:pb-16 lg:pt-16">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-success-soft text-success">
          <Icons.shop className="h-6 w-6" aria-hidden />
        </span>
        <h1 className="mb-0 mt-4 text-title text-ink">{name} is open</h1>
        <p className="mb-6 mt-2 text-body text-ink-muted">Buyers at {market} can find you now. Three things to do next:</p>
        <ul className="m-0 w-full list-none rounded-[var(--radius-lg)] border border-line bg-surface p-0 text-left">
          {nextSteps.map((s, i) => (
            <li key={s.title} className={cn(i > 0 && "border-t border-line")}>
              <Link href={s.href} className="flex min-h-16 items-center gap-3 px-4 py-3">
                <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-fill-muted text-ink">
                  <s.icon className="h-5 w-5" aria-hidden />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-body font-medium text-ink">{s.title}</span>
                  <span className="text-body-sm text-ink-muted">{s.text}</span>
                </span>
                <ChevronRight className="h-5 w-5 flex-none text-ink-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-6 hidden w-full flex-col gap-2 lg:flex">
          <Button variant="primary" size="lg" block href="/shop/products/new">
            Add my first product
          </Button>
          <Button variant="ghost" size="lg" block href="/shop/my-shop" className="text-ink-brand">
            Go to my shop
          </Button>
        </div>
      </main>
      <div className="fixed inset-x-0 bottom-0 z-[var(--z-nav)] flex flex-col gap-1 border-t border-line bg-surface px-4 pb-[calc(8px+env(safe-area-inset-bottom))] pt-3 lg:hidden">
        <Button variant="primary" size="lg" block href="/shop/products/new">
          Add my first product
        </Button>
        <Button variant="ghost" size="lg" block href="/shop/my-shop" className="text-ink-brand">
          Go to my shop
        </Button>
      </div>
    </div>
  );
}

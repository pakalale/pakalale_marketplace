"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Camera, Clock, Copy, Lock, LogOut, Palette, Plus, Trash2, User as UserIcon, Wallet, X } from "lucide-react";
import {
  Banner,
  Button,
  Dialog,
  EmptyState,
  IconButton,
  ListRow,
  ListRowSkeleton,
  LogoSlot,
  PhoneField,
  SelectField,
  Skeleton,
  Switch,
  TextArea,
  TextField,
  TopBar,
  detectNetwork,
} from "@/components/pk";
import { deviceWord } from "@/lib/deviceWord";
import { useKept } from "@/lib/pageMemory";
import { Icons } from "@/components/icons";
import ImageViewerModal from "@/components/ImageViewerModal";
import { SettingsFrame, SettingsScopeProvider, type SettingsScope } from "@/components/account/AccountSettings";
import { ShopDesktopBar } from "@/components/shop/ShopHome";
import { refreshOwnShop, useOwnShop } from "@/components/shop/useOwnShop";
import { useAuthStore } from "@/store/authStore";
import { useUpload } from "@/hooks/useUpload";
import { useInstallMode } from "@/hooks/useInstallMode";
import { useInstallStore } from "@/store/installStore";
import { cn } from "@/lib/utils";
import type { Pin } from "./PinPicker";

const PinPicker = dynamic(() => import("./PinPicker"), { ssr: false, loading: () => <Skeleton className="h-full w-full rounded-none" /> });

const BASE = "/shop/settings";
type Mobile = "AirtelMoney" | "MtnMomo" | "ZamtelKwacha";
type Method = "Cash" | Mobile;
interface Payment {
  method: Method | string;
  number: string | null;
  accountName: string | null;
  active: boolean;
}
interface WeekDay {
  day: string;
  closed: boolean;
  open: string;
  close: string;
}
interface SpecialDay {
  id: string;
  date: string;
  label: string;
  isClosed: boolean;
  opensAt: string | null;
  closesAt: string | null;
}
interface ShopData {
  id: string;
  name: string;
  description: string;
  specialties: string[];
  logo: string | null;
  cover: string | null;
  contactPhone: string;
  contactEmail: string;
  contactWhatsapp: string | null;
  marketId: string | null;
  marketName: string | null;
  stall: string;
  directions: string;
  pin: Pin | null;
  week: WeekDay[] | null;
  specialDays: SpecialDay[];
  payments: Payment[];
  ownerName: string;
}
interface Settings {
  shop: ShopData | null;
  categories: string[];
}

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const DAY_NAME: Record<string, string> = { monday: "Monday", tuesday: "Tuesday", wednesday: "Wednesday", thursday: "Thursday", friday: "Friday", saturday: "Saturday", sunday: "Sunday" };
const MOBILE: { key: Mobile; label: string; logo: string; network: "airtel" | "mtn" | "zamtel" }[] = [
  { key: "AirtelMoney", label: "Airtel Money", logo: "Airtel", network: "airtel" },
  { key: "MtnMomo", label: "MTN MoMo", logo: "MTN", network: "mtn" },
  { key: "ZamtelKwacha", label: "Zamtel Kwacha", logo: "Zamtel", network: "zamtel" },
];
const METHOD_NAME: Record<string, string> = { Cash: "Cash", AirtelMoney: "Airtel Money", MtnMomo: "MTN MoMo", ZamtelKwacha: "Zamtel Kwacha" };
// A usual week to start from when the shop never set its hours.
const USUAL_WEEK: WeekDay[] = DAYS.map((day) => ({ day, closed: day === "sunday", open: "08:00", close: "18:00" }));
const FALLBACK_CENTER: Pin = { lat: -15.4167, lng: 28.2833 };

const shopLink = (id: string) => (typeof window === "undefined" ? `/s/${id}` : `${window.location.origin}/s/${id}`);
const localPhone = (raw: string | null | undefined) => (raw ?? "").replace(/^\+?260/, "").replace(/^0/, "");

/** "Mon to Sat, 08:00 to 18:00", or the days one by one when they differ. */
function weekLine(week: WeekDay[] | null) {
  if (!week) return "Not set yet";
  const open = week.filter((d) => !d.closed);
  if (open.length === 0) return "Closed every day";
  const same = open.every((d) => d.open === open[0].open && d.close === open[0].close);
  const short = (d: string) => DAY_NAME[d].slice(0, 3);
  const idx = open.map((d) => DAYS.indexOf(d.day));
  const run = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  const days = open.length === 7 ? "Every day" : run && open.length > 2 ? `${short(open[0].day)} to ${short(open[open.length - 1].day)}` : open.map((d) => short(d.day)).join(", ");
  return same ? `${days}, ${open[0].open} to ${open[0].close}` : `${days}, hours vary`;
}

/** "Thu 25 Dec" in Lusaka. */
function dayLabel(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lusaka" }).replace(",", "");
}

/* ------------------------------------------------------------- scope */

/** Puts the personal settings pages (and the shop's) inside Shop settings. */
export function ShopSettingsScope({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const shop = useOwnShop(user?.id);
  const scope = useMemo<SettingsScope>(
    () => ({
      kind: "shop",
      base: BASE,
      profileHref: `${BASE}/me`,
      heading: "Shop settings",
      subheading: shop ? `${shop.name} · ${shop.marketName ?? "No market yet"}` : undefined,
      sections: [
        { href: BASE, label: "Overview", icon: Icons.settings },
        { href: `${BASE}/profile`, label: "Shop profile", icon: Icons.shop },
        { href: `${BASE}/location`, label: "Location", icon: Icons.marketLocation },
        { href: `${BASE}/hours`, label: "Opening hours", icon: Clock },
        { href: `${BASE}/payments`, label: "Payments", icon: Wallet },
        { href: `${BASE}/me`, label: "Your profile", icon: UserIcon },
        { href: `${BASE}/notifications`, label: "Notifications", icon: Icons.notifications },
        { href: `${BASE}/privacy`, label: "Privacy and security", icon: Lock },
        { href: `${BASE}/appearance`, label: "Appearance", icon: Palette },
      ],
      desktopBar: <ShopDesktopBar shop={shop} />,
      homeHeader: <TopBar title="Shop settings" backHref="/shop/my-shop" />,
    }),
    [shop]
  );
  return <SettingsScopeProvider value={scope}>{children}</SettingsScopeProvider>;
}

/* ------------------------------------------------------------- data */

function useShopSettings() {
  const [data, setData] = useKept<Settings | null>("shop-settings", null);
  // Goes up when the server's answer differs from what was remembered, so a form
  // that already opened starts again from the current values, not the old ones.
  const [version, setVersion] = useState(0);
  const shown = useRef(data);
  useEffect(() => {
    shown.current = data;
  }, [data]);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    fetch("/api/shop/settings")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Settings) => {
        if (!live) return;
        if (shown.current && JSON.stringify(shown.current) !== JSON.stringify(d)) setVersion((n) => n + 1);
        setData(d);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [attempt, setData]);
  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };
  /** Saves one section; returns the field the server objected to, if any. */
  const save = useCallback(async (section: string, payload: unknown): Promise<{ ok: true } | { ok: false; field?: string; error: string }> => {
    try {
      const res = await fetch("/api/shop/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ section, data: payload }) });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, field: result.field, error: result.error || "That didn't save. Try again." };
      setData(result);
      return { ok: true };
    } catch {
      return { ok: false, error: "No connection. Try again." };
    }
  }, [setData]);
  return { data, setData, failed: failed && !data, retry, save, version };
}

function Loading() {
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
      <ListRowSkeleton />
      <ListRowSkeleton />
      <ListRowSkeleton />
    </div>
  );
}

function States({ failed, retry, data, version, children }: { failed: boolean; retry: () => void; data: Settings | null; version: number; children: (shop: ShopData, categories: string[]) => ReactNode }) {
  if (failed)
    return (
      <EmptyState icon={Icons.error} title="This didn't load" action={<Button variant="primary" onClick={retry}>Try again</Button>}>
        Check your internet and try again.
      </EmptyState>
    );
  if (!data) return <Loading />;
  if (!data.shop)
    return (
      <EmptyState icon={Icons.shop} title="Open your shop first" action={<Button variant="primary" href="/shop/open">Open my shop</Button>}>
        Shop settings come after your shop is open.
      </EmptyState>
    );
  return <Fragment key={version}>{children(data.shop, data.categories)}</Fragment>;
}

function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      {title && <h2 className="m-0 px-1 text-title-sm text-ink">{title}</h2>}
      <div className="overflow-hidden rounded-[var(--radius-lg)] border border-line bg-surface">{children}</div>
    </section>
  );
}

function SaveButton({ busy, onClick, label = "Save" }: { busy: boolean; onClick: () => void; label?: string }) {
  return (
    <Button variant="primary" size="lg" block loading={busy} onClick={onClick} className="lg:w-auto lg:min-w-40">
      {label}
    </Button>
  );
}

/* ------------------------------------------------------------- home */

export function ShopSettingsHome() {
  const router = useRouter();
  const { logout } = useAuthStore();
  const { data, failed, retry, version } = useShopSettings();
  const installMode = useInstallMode();
  const install = useInstallStore((s) => s.install);
  const user = useAuthStore((s) => s.user);
  const own = useOwnShop(user?.id);

  const share = async (id: string, name: string) => {
    const url = shopLink(id);
    try {
      if (navigator.share) await navigator.share({ title: name, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success("Link copied");
      }
    } catch {
      /* closed the share sheet */
    }
  };

  return (
    <SettingsFrame title="Shop settings">
      <div className="flex flex-col gap-5 lg:max-w-[640px]">
        <States failed={failed} retry={retry} data={data} version={version}>
          {(shop) => {
            const payments = shop.payments.filter((p) => p.active).map((p) => METHOD_NAME[p.method] ?? p.method);
            return (
              <>
                <Group title="Your shop">
                  <ListRow icon={Icons.shop} title="Shop profile" subtitle="Name, logo, cover, about" href={`${BASE}/profile`} />
                  <ListRow icon={Icons.marketLocation} title="Location and map pin" subtitle={[shop.stall, shop.marketName].filter(Boolean).join(", ") || "Not set yet"} href={`${BASE}/location`} />
                  <ListRow icon={Clock} title="Opening hours" subtitle={weekLine(shop.week)} href={`${BASE}/hours`} />
                  <ListRow icon={Wallet} title="Payments" subtitle={payments.length ? payments.join(", ") : "None turned on"} href={`${BASE}/payments`} />
                  <ListRow icon={Icons.share} title="Shop link" subtitle={shopLink(shop.id).replace(/^https?:\/\//, "")} onClick={() => void share(shop.id, shop.name)} end={<Copy className="h-5 w-5 text-ink-muted" aria-hidden />} />
                  <ListRow icon={Icons.verified} title="Verification" subtitle={own?.verified ? "Verified" : "Get the blue tick"} href="/shop/verify" />
                </Group>
              </>
            );
          }}
        </States>
        <Group title="You">
          <ListRow icon={UserIcon} title="Your profile" subtitle="Your name, photo and phone" href={`${BASE}/me`} />
          <ListRow icon={Icons.notifications} title="Notifications" href={`${BASE}/notifications`} />
          <ListRow icon={Lock} title="Privacy and security" href={`${BASE}/privacy`} />
          <ListRow icon={Palette} title="Appearance" href={`${BASE}/appearance`} />
          <ListRow icon={Icons.info} title="Help and contact" href="/help" />
        </Group>
        {installMode && (
          <Group>
            <ListRow icon={Icons.installApp} title="Install the app" subtitle="Open Pakalale from your home screen" onClick={install} />
          </Group>
        )}
        <Group>
          <ListRow
            icon={LogOut}
            title="Sign out"
            onClick={() => {
              logout();
              router.replace("/");
            }}
            end={<span />}
          />
        </Group>
      </div>
    </SettingsFrame>
  );
}

/* ------------------------------------------------------- shop profile */

export function ShopProfileSettings() {
  const { data, failed, retry, save, version } = useShopSettings();
  return (
    <States failed={failed} retry={retry} data={data} version={version}>
      {(shop, categories) => <ProfileForm key={shop.id} shop={shop} categories={categories} save={save} />}
    </States>
  );
}

function ProfileForm({ shop, categories, save }: { shop: ShopData; categories: string[]; save: ReturnType<typeof useShopSettings>["save"] }) {
  const [name, setName] = useState(shop.name);
  const [specialties, setSpecialties] = useState<string[]>(shop.specialties.length ? shop.specialties.slice(0, 3) : [""]);
  const [description, setDescription] = useState(shop.description);
  const [logo, setLogo] = useState(shop.logo);
  const [cover, setCover] = useState(shop.cover);
  const [viewing, setViewing] = useState<string | null>(null);
  const [phone, setPhone] = useState(localPhone(shop.contactPhone));
  const [whatsapp, setWhatsapp] = useState(localPhone(shop.contactWhatsapp));
  const [email, setEmail] = useState(shop.contactEmail);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const logoRef = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLInputElement>(null);
  const logoUp = useUpload({ folder: "pakalale/shops", type: "image" });
  const coverUp = useUpload({ folder: "pakalale/shops", type: "image" });
  // Old typed-in kinds stay choosable for this shop.
  const allKinds = [...new Set([...categories, ...shop.specialties])];

  const pick = async (file: File | undefined, which: "logo" | "cover") => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setErrors((e) => ({ ...e, [which]: "Use a photo (JPG, PNG or WebP)" }));
    const result = await (which === "logo" ? logoUp : coverUp).upload(file);
    if (!result?.url) return setErrors((e) => ({ ...e, [which]: "The photo didn't upload. Try again." }));
    if (which === "logo") setLogo(result.url);
    else setCover(result.url);
    setErrors(({ [which]: _gone, ...rest }) => (void _gone, rest));
  };

  const submit = async () => {
    setBusy(true);
    const result = await save("profile", { name, specialties: specialties.filter(Boolean), description, logo, cover, contactPhone: phone, contactWhatsapp: whatsapp, contactEmail: email });
    setBusy(false);
    if (result.ok) {
      setErrors({});
      refreshOwnShop();
      toast.success("Shop profile saved");
    } else {
      setErrors(result.field ? { [result.field]: result.error } : {});
      if (!result.field) toast.error(result.error);
    }
  };

  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");
  return (
    <SettingsFrame title="Shop profile" footer={<SaveButton busy={busy} onClick={() => void submit()} label="Save changes" />}>
      <div className="flex flex-col gap-5 lg:max-w-[560px]">
        <div className="pk-field">
          <span className="pk-label">Cover and logo</span>
          <div className="relative">
            <div className="relative h-36 overflow-hidden rounded-[var(--radius-md)] bg-fill-muted px-3 pb-3">
              {cover ? (
                <button type="button" className="h-full w-full" onClick={() => setViewing(cover)} aria-label="View cover image">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a Cloudinary upload, shown as picked */}
                  <img src={cover} alt="Your cover" className="h-full w-full object-cover" />
                </button>
              ) : (
                <span className="flex h-full items-center justify-center text-ink-muted">
                  <Icons.photos className="h-8 w-8" aria-hidden />
                </span>
              )}
              <Button variant="secondary" size="sm" icon={Camera} loading={coverUp.uploading} onClick={() => coverRef.current?.click()} className="absolute bottom-4 right-4 px-3 py-2 min-h-10 min-w-24 text-sm">
                {cover ? "Change cover" : "Add a cover"}
              </Button>
            </div>
            <div className="relative z-10 -mt-8 ml-4 flex items-end gap-3">
              {logo ? (
                <button type="button" onClick={() => setViewing(logo)} aria-label="View logo image">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a Cloudinary upload, shown as picked */}
                  <img src={logo} alt="Your logo" className="h-[72px] w-[72px] rounded-[var(--radius-md)] border-2 border-surface object-cover" />
                </button>
              ) : (
                <span className="flex h-[72px] w-[72px] items-center justify-center rounded-[var(--radius-md)] border-2 border-surface bg-[#002583] text-title-sm font-bold text-white" aria-hidden>
                  {initials || <Icons.shop className="h-7 w-7" />}
                </span>
              )}
              <Button variant="secondary" size="sm" icon={Camera} loading={logoUp.uploading} onClick={() => logoRef.current?.click()}>
                {logo ? "Change logo" : "Add a logo"}
              </Button>
            </div>
          </div>
          <input ref={logoRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void pick(e.target.files?.[0], "logo")} />
          <input ref={coverRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void pick(e.target.files?.[0], "cover")} />
          {(errors.logo || errors.cover) && <p className="pk-help pk-help-error m-0" role="alert">{errors.logo || errors.cover}</p>}
        </div>

        <TextField label="Shop name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} help="This is how buyers find you." error={errors.name} />
        <div className="flex flex-col gap-3">
          {specialties.map((value, i) => (
            <div key={i} className="flex items-end gap-2">
              <SelectField
                className="min-w-0 flex-1"
                label={i === 0 ? "What you sell" : "And also"}
                value={value}
                placeholder="Choose one"
                options={allKinds.filter((c) => c === value || !specialties.includes(c)).map((c) => ({ value: c, label: c }))}
                onChange={(e) => setSpecialties((list) => list.map((v, j) => (j === i ? e.target.value : v)))}
                help={i === 0 ? "Pick the closest one. Shops can be in up to 3." : undefined}
                error={i === 0 ? errors.specialties : undefined}
              />
              {i > 0 && <IconButton icon={X} label="Remove" className="mb-0.5" onClick={() => setSpecialties((list) => list.filter((_, j) => j !== i))} />}
            </div>
          ))}
          {specialties.length < 3 && specialties.every(Boolean) && (
            <button type="button" className="min-h-11 self-start text-body-sm font-semibold text-ink-brand underline underline-offset-2" onClick={() => setSpecialties((l) => [...l, ""])}>
              Add another
            </button>
          )}
        </div>
        <TextArea label="About your shop" optional rows={3} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />

        <h3 className="m-0 mt-2 text-title-sm text-ink">How buyers reach you</h3>
        <PhoneField label="Shop phone" optional value={phone} onChange={(e) => setPhone(e.target.value)} error={errors.contactPhone} help="Shown on your shop page." />
        <PhoneField label="WhatsApp" optional value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} error={errors.contactWhatsapp} />
        <TextField label="Shop email" optional type="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.contactEmail} />
      </div>
      {viewing && <ImageViewerModal isOpen onClose={() => setViewing(null)} images={[viewing]} alt="Shop image" />}
    </SettingsFrame>
  );
}

/* ------------------------------------------------------------ location */

interface Market {
  id: string;
  name: string;
  lat: number | null;
  lng: number | null;
}

export function LocationSettings() {
  const { data, failed, retry, save, version } = useShopSettings();
  return (
    <States failed={failed} retry={retry} data={data} version={version}>
      {(shop) => <LocationForm key={shop.id} shop={shop} save={save} />}
    </States>
  );
}

function LocationForm({ shop, save }: { shop: ShopData; save: ReturnType<typeof useShopSettings>["save"] }) {
  const [markets, setMarkets] = useKept<Market[] | null>("market-pins", null);
  const [marketId, setMarketId] = useState(shop.marketId ?? "");
  const [stall, setStall] = useState(shop.stall);
  const [directions, setDirections] = useState(shop.directions);
  const [pin, setPin] = useState<Pin | null>(shop.pin);
  const [flyTo, setFlyTo] = useState<{ at: Pin; key: number } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    fetch("/api/discover/markets")
      .then((r) => r.json())
      .then((d) => live && setMarkets((Array.isArray(d.markets) ? d.markets : []).map((m: Market) => ({ id: m.id, name: m.name, lat: m.lat, lng: m.lng })).sort((a: Market, b: Market) => a.name.localeCompare(b.name))))
      .catch(() => live && setMarkets((old) => old ?? []));
    return () => {
      live = false;
    };
  }, [setMarkets]);

  const market = markets?.find((m) => m.id === marketId) ?? null;
  const center: Pin = pin ?? (market?.lat != null && market?.lng != null ? { lat: market.lat, lng: market.lng } : FALLBACK_CENTER);
  const onMove = useCallback((p: Pin) => setPin(p), []);

  const locate = (silent = false) => {
    if (!navigator.geolocation) { if (!silent) toast.error(`This ${deviceWord()} can't share its location`); return; }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setFlyTo({ at: { lat: Number(coords.latitude.toFixed(6)), lng: Number(coords.longitude.toFixed(6)) }, key: Date.now() }),
      () => { if (!silent) toast.error("Location is off. Move the map by hand instead."); },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 }
    );
  };

  // Auto-collect the shop's location on first open so the pin isn't set by hand.
  useEffect(() => {
    if (pin) return;
    locate(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async () => {
    setBusy(true);
    const result = await save("location", { marketId, stall, directions, pin });
    setBusy(false);
    if (result.ok) {
      setErrors({});
      refreshOwnShop();
      toast.success("Location saved");
    } else {
      setErrors(result.field ? { [result.field]: result.error } : {});
      if (!result.field) toast.error(result.error);
    }
  };

  return (
    <SettingsFrame title="Location" footer={<SaveButton busy={busy} onClick={() => void submit()} />}>
      <div className="flex flex-col gap-5 lg:max-w-[560px]">
        <Banner tone="info">Buyers see your market and stall on every product, and get directions to the pin.</Banner>
        {markets ? (
          <SelectField
            label="Market"
            value={marketId}
            placeholder="Choose your market"
            options={markets.map((m) => ({ value: m.id, label: m.name }))}
            onChange={(e) => {
              const m = markets.find((x) => x.id === e.target.value);
              setMarketId(e.target.value);
              // The old pin belongs to the old market.
              setPin(null);
              if (m?.lat != null && m?.lng != null) setFlyTo({ at: { lat: m.lat, lng: m.lng }, key: Date.now() });
            }}
            error={errors.market}
          />
        ) : (
          <Skeleton className="h-[76px] w-full" />
        )}
        <TextField label="Stall or shop number" value={stall} maxLength={40} onChange={(e) => setStall(e.target.value)} help="Buyers use this to find you inside the market." error={errors.stall} />
        <div className="pk-field">
          <span className="pk-label">
            Pin on the map<span className="pk-opt"> (optional)</span>
          </span>
          <div className="relative h-[220px] overflow-hidden rounded-[var(--radius-md)] border border-line">
            <PinPicker key={marketId || "none"} center={center} flyTo={flyTo} onMove={onMove} label={pin ? [stall.trim(), market?.name].filter(Boolean).join(", ") || undefined : undefined} />
            <IconButton icon={Icons.myLocation} label="Use my location" variant="float" className="absolute right-3 top-3 z-[600]" onClick={() => locate(false)} />
          </div>
          {errors.pin ? (
            <p className="pk-help pk-help-error m-0" role="alert">{errors.pin}</p>
          ) : (
            <p className="pk-help m-0">{pin ? "Pin placed. Buyers get directions to this spot." : "Drag the map so the pin sits on your stall. Buyers get directions to this spot."}</p>
          )}
          {pin && (
            <button type="button" className="min-h-11 self-start text-body-sm text-ink-muted underline underline-offset-2" onClick={() => setPin(null)}>
              Remove the pin
            </button>
          )}
        </div>
        <TextField label="How to find you" optional value={directions} maxLength={120} onChange={(e) => setDirections(e.target.value)} placeholder="Second row from the main gate" error={errors.directions} />
      </div>
    </SettingsFrame>
  );
}

/* --------------------------------------------------------------- hours */

export function HoursSettings() {
  const { data, setData, failed, retry, save, version } = useShopSettings();
  return (
    <States failed={failed} retry={retry} data={data} version={version}>
      {(shop) => <HoursForm key={shop.id} shop={shop} save={save} onSpecialDays={(next) => setData(next)} />}
    </States>
  );
}

// Every half hour, 24-hour clock: native time fields follow the phone's
// language and can show 12-hour times, which buyers here don't use.
const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

function TimeInput({ value, onChange, label, invalid }: { value: string; onChange: (v: string) => void; label: string; invalid?: boolean }) {
  // A time saved off the half hour (from the old settings page) stays choosable.
  const options = TIMES.includes(value) ? TIMES : [...TIMES, value].sort();
  return (
    <span className={cn("pk-input relative !h-11 w-[76px] !px-0", invalid && "pk-input-error")}>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className="h-full w-full appearance-none bg-transparent px-2 text-center">
        {options.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>
    </span>
  );
}

function HoursForm({ shop, save, onSpecialDays }: { shop: ShopData; save: ReturnType<typeof useShopSettings>["save"]; onSpecialDays: (next: Settings) => void }) {
  const [week, setWeek] = useState<WeekDay[]>(shop.week ?? USUAL_WEEK);
  const [error, setError] = useState<{ field?: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  const setDay = (day: string, change: Partial<WeekDay>) => setWeek((w) => w.map((d) => (d.day === day ? { ...d, ...change } : d)));
  const copyMonday = () => {
    const monday = week[0];
    setWeek((w) => w.map((d) => (d.closed ? d : { ...d, open: monday.open, close: monday.close })));
    toast.success("Monday's hours copied to every open day");
  };

  const submit = async () => {
    const bad = week.find((d) => !d.closed && d.close <= d.open);
    if (bad) return setError({ field: bad.day, text: `${DAY_NAME[bad.day]}: closing time must be after opening time` });
    setBusy(true);
    const result = await save("hours", week);
    setBusy(false);
    if (result.ok) {
      setError(null);
      toast.success("Opening hours saved");
    } else setError({ field: result.field, text: result.error });
  };

  const remove = async (id: string) => {
    setRemoving(id);
    const res = await fetch(`/api/shop/settings/special-days?id=${id}`, { method: "DELETE" }).catch(() => null);
    setRemoving(null);
    if (res?.ok) onSpecialDays(await res.json());
    else toast.error("That didn't work. Try again.");
  };

  return (
    <SettingsFrame title="Opening hours" footer={<SaveButton busy={busy} onClick={() => void submit()} />}>
      <div className="flex flex-col gap-5 lg:max-w-[560px]">
        {!shop.week && <Banner tone="info">You haven&apos;t set your hours yet. Here&apos;s a usual week to start from: change it and save.</Banner>}
        {error && <Banner tone="danger">{error.text}</Banner>}
        <Group>
          {week.map((d) => (
            // Narrow phones put the times under the day.
            <div key={d.day} className="flex min-h-14 flex-wrap items-center gap-x-2 gap-y-1 px-4 py-1.5 [&+&]:border-t [&+&]:border-line">
              <input
                type="checkbox"
                role="switch"
                className="pk-switch flex-none"
                checked={!d.closed}
                onChange={(e) => setDay(d.day, { closed: !e.target.checked })}
                aria-label={`Open on ${DAY_NAME[d.day]}`}
              />
              <span className="min-w-[88px] flex-1 text-body text-ink">{DAY_NAME[d.day]}</span>
              {d.closed ? (
                <span className="text-body-sm text-ink-muted">Closed</span>
              ) : (
                <span className="ml-auto flex items-center gap-1 text-body-sm text-ink-muted">
                  <TimeInput value={d.open} onChange={(v) => setDay(d.day, { open: v })} label={`${DAY_NAME[d.day]} opens`} invalid={error?.field === d.day} />
                  to
                  <TimeInput value={d.close} onChange={(v) => setDay(d.day, { close: v })} label={`${DAY_NAME[d.day]} closes`} invalid={error?.field === d.day} />
                </span>
              )}
            </div>
          ))}
        </Group>
        {!week[0].closed && (
          <button type="button" onClick={copyMonday} className="-mt-2 flex min-h-11 items-center gap-1.5 self-start text-body-sm font-semibold text-ink-brand">
            <Copy className="h-4 w-4" aria-hidden />
            Copy Monday to all open days
          </button>
        )}

        <Group title="Special days">
          {shop.specialDays.length === 0 && <p className="m-0 px-4 py-3 text-body-sm text-ink-muted">Closed for a holiday, or open different hours? Add the day here.</p>}
          {shop.specialDays.map((s) => (
            <div key={s.id} className="flex min-h-14 items-center gap-3 border-b border-line px-4 py-2">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-body text-ink">{[s.label, dayLabel(s.date)].filter(Boolean).join(", ")}</span>
              </span>
              <span className="text-body-sm text-ink-muted">{s.isClosed ? "Closed" : `${s.opensAt} to ${s.closesAt}`}</span>
              <IconButton icon={Trash2} label={`Remove ${dayLabel(s.date)}`} onClick={() => void remove(s.id)} disabled={removing === s.id} />
            </div>
          ))}
          <button type="button" onClick={() => setAdding(true)} className="flex min-h-12 w-full items-center gap-2 px-4 text-body-sm font-semibold text-ink-brand">
            <Plus className="h-4 w-4" aria-hidden />
            Add a special day
          </button>
        </Group>
        <p className="m-0 px-1 text-caption text-ink-muted">Your shop page shows Open or Closed from these hours, and special days come first.</p>
      </div>
      <SpecialDayDialog open={adding} onClose={() => setAdding(false)} onAdded={onSpecialDays} />
    </SettingsFrame>
  );
}

function SpecialDayDialog({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (next: Settings) => void }) {
  const [date, setDate] = useState("");
  const [label, setLabel] = useState("");
  const [closed, setClosed] = useState(true);
  const [opensAt, setOpensAt] = useState("09:00");
  const [closesAt, setClosesAt] = useState("13:00");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async () => {
    if (!date) return setError("Pick a date");
    setBusy(true);
    const res = await fetch("/api/shop/settings/special-days", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date, label, isClosed: closed, opensAt, closesAt }),
    }).catch(() => null);
    setBusy(false);
    const result = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) return setError(result.error || "That didn't save. Try again.");
    onAdded(result);
    setDate("");
    setLabel("");
    setClosed(true);
    setError(null);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Add a special day"
      description="A holiday, or a day with different hours."
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" loading={busy} onClick={() => void add()}>
            Add day
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {error && <Banner tone="danger">{error}</Banner>}
        <TextField label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <TextField label="Name" optional value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} placeholder="Christmas Day" />
        <Switch label="Closed all day" checked={closed} onChange={(e) => setClosed(e.target.checked)} />
        {!closed && (
          <span className="flex items-center gap-2 text-body-sm text-ink-muted">
            Open
            <TimeInput value={opensAt} onChange={setOpensAt} label="Opens" />
            to
            <TimeInput value={closesAt} onChange={setClosesAt} label="Closes" />
          </span>
        )}
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------ payments */

export function PaymentSettings() {
  const { data, failed, retry, save, version } = useShopSettings();
  return (
    <States failed={failed} retry={retry} data={data} version={version}>
      {(shop) => <PaymentsForm key={shop.id} shop={shop} save={save} />}
    </States>
  );
}

function PaymentsForm({ shop, save }: { shop: ShopData; save: ReturnType<typeof useShopSettings>["save"] }) {
  const user = useAuthStore((s) => s.user);
  const row = (m: string) => shop.payments.find((p) => p.method === m);
  const [cash, setCash] = useState(Boolean(row("Cash")?.active));
  const [mobile, setMobile] = useState<Record<Mobile, { on: boolean; number: string; accountName: string }>>(() =>
    Object.fromEntries(MOBILE.map((m) => [m.key, { on: Boolean(row(m.key)?.active), number: localPhone(row(m.key)?.number), accountName: row(m.key)?.accountName ?? "" }])) as Record<Mobile, { on: boolean; number: string; accountName: string }>
  );
  const [namesShown, setNamesShown] = useState<Partial<Record<Mobile, boolean>>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: Mobile, change: Partial<(typeof mobile)[Mobile]>) => setMobile((m) => ({ ...m, [k]: { ...m[k], ...change } }));

  const submit = async () => {
    const found: Record<string, string> = {};
    if (!cash && !MOBILE.some((m) => mobile[m.key].on)) found.payments = "Turn on at least one way to pay";
    for (const m of MOBILE) if (mobile[m.key].on && !/^(260)?0?[79]\d{8}$/.test(mobile[m.key].number.replace(/\D/g, ""))) found[m.key] = "Check the number: 9 digits after +260";
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    const result = await save("payments", [
      ...(cash ? [{ method: "Cash" }] : []),
      ...MOBILE.filter((m) => mobile[m.key].on).map((m) => ({ method: m.key, number: mobile[m.key].number, accountName: mobile[m.key].accountName || shop.ownerName })),
    ]);
    setBusy(false);
    if (result.ok) toast.success("Payments saved");
    else setErrors(result.field ? { [result.field]: result.error } : { payments: result.error });
  };

  return (
    <SettingsFrame title="Payments" footer={<SaveButton busy={busy} onClick={() => void submit()} />}>
      <div className="flex flex-col gap-4 lg:max-w-[560px]">
        <p className="m-0 text-body text-ink-muted">Buyers see these on your products and at checkout. They pay you directly when they collect; Pakalale doesn&apos;t hold or take any money.</p>
        {errors.payments && <Banner tone="danger">{errors.payments}</Banner>}
        <div className="flex flex-col rounded-[var(--radius-lg)] border border-line bg-surface px-4">
          <div className="flex min-h-14 items-center gap-3 py-2">
            <Icons.cash className="h-6 w-6 flex-none text-ink-muted" aria-hidden />
            <Switch label="Cash" checked={cash} onChange={(e) => setCash(e.target.checked)} />
          </div>
          {MOBILE.map((m) => {
            const d = mobile[m.key];
            return (
              <div key={m.key} className="flex flex-col border-t border-line py-2">
                <div className="flex min-h-12 items-center gap-3">
                  <LogoSlot name={m.logo} size="sm" />
                  <Switch
                    label={m.label}
                    checked={d.on}
                    onChange={(e) => {
                      const on = e.target.checked;
                      const own = user?.phone && detectNetwork(user.phone) === m.network ? localPhone(user.phone) : "";
                      set(m.key, { on, number: on && !d.number ? own : d.number });
                    }}
                  />
                </div>
                {d.on && (
                  <div className="flex flex-col gap-1 pb-2 pt-1">
                    <PhoneField label="Number buyers pay to" value={d.number} onChange={(e) => set(m.key, { number: e.target.value })} error={errors[m.key]} />
                    {namesShown[m.key] ? (
                      <TextField label="Name on it" value={d.accountName || shop.ownerName} maxLength={120} onChange={(e) => set(m.key, { accountName: e.target.value })} help="As it shows when someone sends money." />
                    ) : (
                      <p className="m-0 text-caption text-ink-muted">
                        Name on it: {d.accountName || shop.ownerName}{" "}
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
      </div>
    </SettingsFrame>
  );
}

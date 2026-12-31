"use client";

import { createContext, useContext, useEffect, useRef, useState, type ElementType, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Camera, Download, KeyRound, Lock, LogOut, Palette, User as UserIcon } from "lucide-react";
import { useDeviceWord, type DeviceWord } from "@/lib/deviceWord";
import { useKept } from "@/lib/pageMemory";
import { Avatar, Button, Dialog, TextArea, ListRow, ListRowSkeleton, PhoneField, SelectField, Skeleton, Switch, TextField, TopBar, EmptyState } from "@/components/pk";
import ImageViewerModal from "@/components/ImageViewerModal";
import { Icons } from "@/components/icons";
import { DesktopBar } from "@/components/discover/shared";
import { PasswordInput, StrengthMeter } from "@/components/auth/AuthFrame";
import PushSettings from "@/components/pwa/PushSettings";
import { useTheme } from "@/components/theme/ThemeProvider";
import { setDataSaver, useDataSaver } from "@/lib/dataSaver";
import { useAuthStore } from "@/store/authStore";
import { usePushStore } from "@/store/pushStore";
import { useInstallMode } from "@/hooks/useInstallMode";
import { useInstallStore } from "@/store/installStore";
import { useUpload } from "@/hooks/useUpload";
import type { ThemePreference } from "@/lib/theme";
import { cn } from "@/lib/utils";

type PushKind = "OrderUpdates" | "Messages" | "PriceDrops" | "BackInStock";
interface Summary {
  activeOrders: number;
  savedProducts: number;
  followedShops: number;
  hasPassword: boolean;
  google: boolean;
  market: { slug: string; name: string } | null;
  locationText: string | null;
  showMarketOnProfile: boolean;
  push: Record<PushKind, boolean>;
}

const BASE = "/customer/settings";
const SECTIONS: ScopeSection[] = [
  { href: BASE, label: "Account", icon: Icons.account },
  { href: `${BASE}/profile`, label: "Profile", icon: UserIcon },
  { href: `${BASE}/notifications`, label: "Notifications", icon: Icons.notifications },
  { href: `${BASE}/privacy`, label: "Privacy and security", icon: Lock },
  { href: `${BASE}/appearance`, label: "Appearance", icon: Palette },
];

export interface ScopeSection {
  href: string;
  label: string;
  icon: ElementType;
}

/**
 * Where these pages live. Buyers have them under /customer/settings; shop
 * owners get the same personal pages inside Shop settings, with the shop's
 * sections in the desktop list.
 */
export interface SettingsScope {
  kind: "customer" | "shop";
  base: string;
  /** The person's own profile page (buyers: /profile, shop owners: /me). */
  profileHref: string;
  sections: ScopeSection[];
  heading: string;
  subheading?: string;
  desktopBar: ReactNode;
  /** The phone header on the settings home page. */
  homeHeader: ReactNode;
}

const ScopeContext = createContext<SettingsScope | null>(null);
export const SettingsScopeProvider = ScopeContext.Provider;

function useScope(): SettingsScope {
  const user = useAuthStore((s) => s.user);
  const scope = useContext(ScopeContext);
  return (
    scope ?? {
      kind: "customer",
      base: BASE,
      profileHref: `${BASE}/profile`,
      sections: SECTIONS,
      heading: "Settings",
      subheading: user ? `${`${user.firstName} ${user.lastName ?? ""}`.trim()} · ${user.email}` : undefined,
      desktopBar: <DesktopBar />,
      homeHeader: (
        <header className="pk-topbar pk-shell-mobile-only">
          <h1 className="pk-topbar-title m-0">Account</h1>
          <div className="ml-auto flex items-center">
            <Link href="/customer/notifications" aria-label="Notifications" className="flex h-11 w-11 items-center justify-center text-ink">
              <Icons.notifications className="h-6 w-6" aria-hidden />
            </Link>
          </div>
        </header>
      ),
    }
  );
}

const themeLabel = (pref: ThemePreference, device: DeviceWord) => (pref === "light" ? "Light" : pref === "dark" ? "Dark" : `Same as ${device}`);
/** "+260975623742" or "0975623742" → "+260 97 562 3742"; anything else as typed. */
function showPhone(raw: string | null | undefined) {
  const digits = (raw ?? "").replace(/\D/g, "");
  const local = digits.startsWith("260") ? digits.slice(3) : digits.startsWith("0") ? digits.slice(1) : digits;
  return /^\d{9}$/.test(local) ? `+260 ${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5)}` : raw ?? "";
}
/** The part after +260, for the phone field. */
const localPhone = (raw: string | null | undefined) => (raw ?? "").replace(/^\+?260/, "").replace(/^0/, "");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** One fetch of what the settings pages show; each page patches it after a save. */
function useSummary() {
  const [data, setData] = useKept<Summary | null>("account", null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    fetch("/api/user/account")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => live && setData(d))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [attempt, setData]);
  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };
  return { data, setData, failed: failed && !data, retry };
}

export function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <EmptyState icon={Icons.error} title="This didn't load" action={<Button variant="primary" onClick={onRetry}>Try again</Button>}>
      Check your internet and try again.
    </EmptyState>
  );
}

export function Group({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("flex flex-col gap-2", className)}>
      {title && <h2 className="m-0 px-1 text-title-sm text-ink">{title}</h2>}
      <div className="overflow-hidden rounded-[var(--radius-lg)] border border-line bg-surface">{children}</div>
    </section>
  );
}

/** A row of a settings card; rows after the first get a hairline. */
function Row({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("px-4 py-2 [&+&]:border-t [&+&]:border-line", className)}>{children}</div>;
}

/**
 * Phone: a top bar with back to Account. Desktop: "Settings", the person,
 * and the sections on the left.
 */
export function SettingsFrame({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  const pathname = usePathname();
  const scope = useScope();
  const isHome = pathname === scope.base;
  return (
    <div className="flex min-h-dvh flex-col">
      {isHome ? scope.homeHeader : <TopBar title={title} backHref={scope.base} />}
      {scope.desktopBar}
      <div className={cn("mx-auto w-full max-w-[1000px] flex-1 px-4 pb-10 pt-3 lg:px-6 lg:pt-8", footer && "pb-32 lg:pb-10")}>
        <div className="mb-6 hidden lg:block">
          <h1 className="m-0 text-headline font-bold text-ink">{scope.heading}</h1>
          {scope.subheading && <p className="mb-0 mt-1 text-body text-ink-muted">{scope.subheading}</p>}
        </div>
        <div className="lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10">
          <nav aria-label="Settings" className="hidden lg:block">
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {scope.sections.map((s) => {
                const active = pathname === s.href || (s.href !== scope.base && pathname.startsWith(s.href));
                return (
                  <li key={s.href}>
                    <Link
                      href={s.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex min-h-11 items-center gap-3 rounded-[var(--radius-md)] px-3 text-body",
                        active ? "bg-brand-soft font-semibold text-ink-brand" : "text-ink hover:bg-fill-hover"
                      )}
                    >
                      <s.icon className="h-5 w-5" aria-hidden />
                      {s.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <main className="min-w-0">
            {!isHome && <h2 className="mb-4 mt-0 hidden text-title text-ink lg:block">{title}</h2>}
            {children}
            {footer && <div className="mt-6 hidden lg:flex lg:max-w-[560px] lg:justify-end">{footer}</div>}
          </main>
        </div>
      </div>
      {footer && (
        <div className="fixed inset-x-0 bottom-0 z-[var(--z-nav)] border-t border-line bg-surface px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 lg:hidden">
          {footer}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------- Account */

export function AccountHome() {
  const router = useRouter();
  const { user, logout } = useAuthStore();
  const { data, failed, retry } = useSummary();
  const { preference } = useTheme();
  const device = useDeviceWord();
  const pushStatus = usePushStore((s) => s.status);
  const refreshPush = usePushStore((s) => s.refresh);
  useEffect(() => {
    void refreshPush();
  }, [refreshPush]);
  const installMode = useInstallMode();
  const install = useInstallStore((s) => s.install);
  const name = user ? `${user.firstName} ${user.lastName ?? ""}`.trim() : "";

  const signOut = () => {
    logout();
    router.replace("/");
  };

  const details = [showPhone(user?.phone), data?.market?.name].filter(Boolean).join(" · ") || user?.email;
  const savedLine = data ? [data.savedProducts ? plural(data.savedProducts, "product") : null, data.followedShops ? plural(data.followedShops, "shop") : null].filter(Boolean).join(", ") || "Nothing saved yet" : undefined;

  return (
    <SettingsFrame title="Account">
      <div className="flex flex-col gap-4 lg:max-w-[640px]">
        <div className="flex items-center gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4">
          <Avatar name={name || "You"} src={user?.avatar} size="xl" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-title-sm text-ink">{name}</span>
            <span className="truncate text-body-sm text-ink-muted">{details}</span>
          </div>
          <Button variant="secondary" size="sm" icon={Icons.edit} href={`${BASE}/profile`}>
            Edit
          </Button>
        </div>

        {failed && <LoadFailed onRetry={retry} />}

        <Group>
          <ListRow icon={Icons.ordersCustomer} title="My orders" subtitle={data ? (data.activeOrders ? `${data.activeOrders} active` : "None open") : undefined} href="/customer/orders" />
          <ListRow icon={Icons.saveProduct} title="Saved" subtitle={savedLine} href="/customer/saved" />
          <ListRow icon={Icons.shop} title="Shops" subtitle={data?.followedShops ? `You follow ${data.followedShops}` : "Find shops to follow"} href="/shops" />
          {user && <ListRow icon={UserIcon} title="Public profile" subtitle="What shops see" href={`/customer/profile/${user.id}`} />}
        </Group>

        <Group title="Settings" className="lg:hidden">
          <ListRow icon={Icons.notifications} title="Notifications" subtitle={pushStatus === "on" ? `Push on this ${device}` : pushStatus ? `Push is off on this ${device}` : undefined} href={`${BASE}/notifications`} />
          <ListRow icon={Lock} title="Privacy and security" href={`${BASE}/privacy`} />
          <ListRow icon={Palette} title="Appearance" subtitle={themeLabel(preference, device)} href={`${BASE}/appearance`} />
        </Group>

        <Group>
          <ListRow icon={Icons.info} title="Help and contact" subtitle="Answers, and a message to Pakalale" href="/help" />
        </Group>

        {installMode && (
          <Group>
            <ListRow icon={Download} title="Install the app" subtitle="Open Pakalale from your home screen" onClick={install} />
          </Group>
        )}

        <Group>
          <ListRow icon={LogOut} title="Sign out" onClick={signOut} end={<span />} />
        </Group>
      </div>
    </SettingsFrame>
  );
}

/* ------------------------------------------------------------- Profile */

interface Market {
  slug: string;
  name: string;
}

export function ProfileEdit() {
  const scope = useScope();
  const { user, updateUser } = useAuthStore();
  const { data, failed, retry } = useSummary();
  const [name, setName] = useState(user ? `${user.firstName} ${user.lastName ?? ""}`.trim() : "");
  const [phone, setPhone] = useState(localPhone(user?.phone));
  const [avatar, setAvatar] = useState<string | null>(user?.avatar ?? null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [bio, setBio] = useState(user?.bio ?? "");
  const [market, setMarket] = useState<string | null>(null);
  const [markets, setMarkets] = useKept<Market[] | null>("market-names", null);
  const [errors, setErrors] = useState<{ name?: string; phone?: string; photo?: string }>({});
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const { upload, uploading } = useUpload({ folder: "pakalale/avatars", type: "image" });

  useEffect(() => {
    let live = true;
    fetch("/api/discover/markets")
      .then((r) => r.json())
      .then((d) => live && setMarkets((Array.isArray(d.markets) ? d.markets : []).map((m: Market) => ({ slug: m.slug, name: m.name })).sort((a: Market, b: Market) => a.name.localeCompare(b.name))))
      .catch(() => live && setMarkets((old) => old ?? []));
    return () => {
      live = false;
    };
  }, [setMarkets]);

  // Until the person picks, show what's saved.
  const marketValue = market ?? data?.market?.slug ?? "";

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setErrors((e) => ({ ...e, photo: "Use a photo (JPG, PNG or WebP)" }));
    if (file.size > 5 * 1024 * 1024) return setErrors((e) => ({ ...e, photo: "Use a photo under 5MB" }));
    const result = await upload(file);
    if (result?.url) {
      setAvatar(result.url);
      setErrors(({ photo: _gone, ...rest }) => (void _gone, rest));
    } else setErrors((e) => ({ ...e, photo: "The photo didn't upload. Try again." }));
  };

  const save = async () => {
    const found: typeof errors = {};
    if (!name.trim()) found.name = "Enter your name";
    const digits = phone.replace(/\D/g, "");
    if (digits && !/^(260)?0?[79]\d{8}$/.test(digits)) found.phone = "Check the number: 9 digits after +260";
    setErrors(found);
    if (found.name || found.phone) return;
    setBusy(true);
    try {
      const res = await fetch("/api/user/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone: digits, avatarUrl: avatar ?? "", bio, ...(market !== null ? { marketSlug: market } : {}) }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(result.error || "We couldn't save it. Try again.");
        return;
      }
      updateUser(result.user);
      toast.success("Profile saved");
    } catch {
      toast.error("No connection. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsFrame
      title={scope.kind === "shop" ? "Your profile" : "Edit profile"}
      footer={
        <Button variant="primary" size="lg" block loading={busy} onClick={() => void save()} className="lg:w-auto lg:min-w-40">
          Save
        </Button>
      }
    >
      <div className="flex flex-col gap-5 lg:max-w-[560px]">
        <div className="flex flex-col items-center gap-2 lg:flex-row lg:gap-4">
          <button type="button" onClick={() => avatar && setViewing(avatar)} aria-label="View profile picture" className="flex-none">
            <Avatar name={name || "You"} src={avatar} size="xl" className="!h-[88px] !w-[88px] text-title" />
          </button>
          <div className="flex flex-col items-center gap-1 lg:items-start">
            <Button variant="ghost" size="sm" icon={Camera} loading={uploading} onClick={() => fileRef.current?.click()} className="text-ink-brand">
              {avatar ? "Change photo" : "Add a photo"}
            </Button>
            {avatar && (
              <button type="button" className="min-h-11 text-body-sm text-ink-muted underline underline-offset-2" onClick={() => setAvatar(null)}>
                Remove photo
              </button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void pickPhoto(e.target.files?.[0])} />
        </div>
        {errors.photo && <p className="pk-help pk-help-error m-0 text-center" role="alert">{errors.photo}</p>}

        <TextField label="Your name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} help={scope.kind === "shop" ? "Buyers see it in messages, next to your shop's name." : "Shops see this on your orders and messages."} error={errors.name} />
        <PhoneField label="Phone number" optional value={phone} onChange={(e) => setPhone(e.target.value)} error={errors.phone} help={scope.kind === "shop" ? "Your own number. The shop's phone is in Shop profile." : "Shops see the number you give at checkout while an order is open."} />
        <TextArea label="About you" optional rows={3} maxLength={300} value={bio} onChange={(e) => setBio(e.target.value)} />
        <TextField label="Email" type="email" value={user?.email ?? ""} readOnly disabled help="You sign in with this. It can't be changed here yet." />
        {scope.kind === "shop" ? null : failed ? (
          <LoadFailed onRetry={retry} />
        ) : data && markets ? (
          <SelectField
            label="Nearest market"
            optional
            value={marketValue}
            onChange={(e) => setMarket(e.target.value)}
            placeholder="None chosen"
            options={markets.map((m) => ({ value: m.slug, label: m.name }))}
            help={data.locationText && market === null ? `Saved before as "${data.locationText}". Pick the market it means.` : "We show you shops near here first."}
          />
        ) : (
          <Skeleton className="h-[76px] w-full" />
        )}
      </div>
      {viewing && (<ImageViewerModal isOpen onClose={() => setViewing(null)} images={[viewing]} alt="Profile picture" />)}
    </SettingsFrame>
  );
}

/* ------------------------------------------------------- Notifications */

const KINDS: { group: string; items: { kind: PushKind; title: string; text: string }[] }[] = [
  { group: "Orders", items: [{ kind: "OrderUpdates", title: "Order updates", text: "Confirmed, ready, cancelled" }] },
  { group: "Messages", items: [{ kind: "Messages", title: "New messages from shops", text: "One alert per conversation" }] },
  {
    group: "Saved",
    items: [
      { kind: "PriceDrops", title: "Price drops on saved items", text: "When something you saved gets cheaper" },
      { kind: "BackInStock", title: "Back in stock", text: "When something you saved is back" },
    ],
  },
];

export function NotificationSettings() {
  const device = useDeviceWord();
  const { data, setData, failed, retry } = useSummary();
  const [busy, setBusy] = useState<PushKind | null>(null);

  const flip = async (kind: PushKind, push: boolean) => {
    if (!data) return;
    const before = data.push;
    // Shows at once; goes back if the save fails.
    setData({ ...data, push: { ...data.push, [kind]: push } });
    setBusy(kind);
    try {
      const res = await fetch("/api/user/notifications", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, push }) });
      if (!res.ok) throw new Error();
    } catch {
      setData((d) => (d ? { ...d, push: before } : d));
      toast.error("That didn't save. Try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <SettingsFrame title="Notifications">
      <div className="flex flex-col gap-5 lg:max-w-[640px]">
        <Group title={`This ${device}`}>
          <Row>
            <PushSettings description="Alerts when Pakalale isn't open" />
          </Row>
        </Group>
        {failed ? (
          <LoadFailed onRetry={retry} />
        ) : !data ? (
          <div className="flex flex-col gap-2" aria-busy="true">
            <ListRowSkeleton />
            <ListRowSkeleton />
            <ListRowSkeleton />
          </div>
        ) : (
          KINDS.map((g) => (
            <Group key={g.group} title={g.group}>
              {g.items.map((item) => (
                <Row key={item.kind}>
                  <Switch label={item.title} description={item.text} checked={data.push[item.kind]} disabled={busy === item.kind} onChange={(e) => void flip(item.kind, e.target.checked)} />
                </Row>
              ))}
            </Group>
          ))
        )}
        <p className="m-0 px-1 text-caption text-ink-muted">These choose what we send as a push. Everything still shows in Notifications.</p>
      </div>
    </SettingsFrame>
  );
}

/* ------------------------------------------------ Privacy and security */

export function PrivacySettings() {
  const scope = useScope();
  const { data, setData, failed, retry } = useSummary();
  const [confirmOut, setConfirmOut] = useState(false);
  const [busyOut, setBusyOut] = useState(false);

  const flipMarket = async (show: boolean) => {
    if (!data) return;
    setData({ ...data, showMarketOnProfile: show });
    const res = await fetch("/api/user/privacy", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ showMarketOnProfile: show }) }).catch(() => null);
    if (!res?.ok) {
      setData((d) => (d ? { ...d, showMarketOnProfile: !show } : d));
      toast.error("That didn't save. Try again.");
    }
  };

  const signOutOthers = async () => {
    setBusyOut(true);
    const res = await fetch("/api/user/sessions", { method: "DELETE" }).catch(() => null);
    setBusyOut(false);
    setConfirmOut(false);
    if (res?.ok) toast.success("Signed out everywhere else");
    else toast.error("That didn't work. Try again.");
  };

  return (
    <SettingsFrame title="Privacy and security">
      <div className="flex flex-col gap-5 lg:max-w-[640px]">
        {failed && <LoadFailed onRetry={retry} />}
        <Group title="Sign-in">
          {data ? (
            <ListRow
              icon={KeyRound}
              title={data.hasPassword ? "Change password" : "Set a password"}
              subtitle={data.hasPassword ? "You'll stay signed in here" : "You sign in with Google. A password lets you sign in with your email too."}
              href={`${scope.base}/privacy/password`}
            />
          ) : (
            <ListRowSkeleton />
          )}
          <Row className="flex flex-col gap-2 py-3">
            <span className="text-body font-medium text-ink">Signed in somewhere you don&apos;t use any more?</span>
            <span className="text-body-sm text-ink-muted">Sign out of Pakalale on every other phone and computer. You stay signed in here.</span>
            <Button variant="secondary" size="sm" className="self-start" onClick={() => setConfirmOut(true)}>
              Sign out everywhere else
            </Button>
          </Row>
        </Group>

        <Group title="Privacy">
          <Row>
            {data ? (
              <Switch label="Show my nearest market on my profile" checked={data.showMarketOnProfile} onChange={(e) => void flipMarket(e.target.checked)} />
            ) : (
              <Skeleton className="my-2 h-6 w-full" />
            )}
          </Row>
          <Row className="py-3">
            <p className="m-0 text-body-sm text-ink-muted">Shops see the phone number you give at checkout only while that order is open. Otherwise they message you in Pakalale.</p>
          </Row>
        </Group>

        <Group title="Your data">
          <ListRow icon={Download} title="Download my data" subtitle="Your orders, messages, posts and saved items, as a file" href="/api/user/export" />
          {scope.kind === "customer" ? (
            <ListRow icon={Icons.delete} title="Delete my account" subtitle="30 days to change your mind" href={`${scope.base}/privacy/delete`} />
          ) : (
            <ListRow icon={Icons.delete} title="Close my shop and account" subtitle="Message us and we'll do it with you" href="/contact" />
          )}
        </Group>
      </div>

      <Dialog
        open={confirmOut}
        onOpenChange={setConfirmOut}
        title="Sign out everywhere else?"
        description="Every other phone and computer will need to sign in again. You stay signed in here."
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirmOut(false)}>
              Keep them
            </Button>
            <Button variant="primary" loading={busyOut} onClick={() => void signOutOthers()}>
              Sign out others
            </Button>
          </>
        }
      />
    </SettingsFrame>
  );
}

export function PasswordChange() {
  const router = useRouter();
  const scope = useScope();
  const { data, failed, retry } = useSummary();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [shown, setShown] = useState(false);
  const [errors, setErrors] = useState<{ current?: string; next?: string }>({});
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const found: typeof errors = {};
    if (data?.hasPassword && !current) found.current = "Enter your current password";
    if (next.length < 8) found.next = "Use at least 8 characters";
    setErrors(found);
    if (found.current || found.next) return;
    setBusy(true);
    try {
      const res = await fetch("/api/user/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ current, next }) });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (result.code === "CURRENT") setErrors({ current: result.error });
        else if (result.code === "NEW") setErrors({ next: result.error });
        else toast.error(result.error || "We couldn't save it. Try again.");
        return;
      }
      toast.success(data?.hasPassword ? "Password changed. Other devices are signed out." : "Password set");
      router.replace(`${scope.base}/privacy`);
    } catch {
      toast.error("No connection. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const title = data && !data.hasPassword ? "Set a password" : "Change password";
  return (
    <SettingsFrame
      title={title}
      footer={
        <Button variant="primary" size="lg" block loading={busy} disabled={!data} onClick={() => void save()} className="lg:w-auto lg:min-w-40">
          Save password
        </Button>
      }
    >
      <div className="flex flex-col gap-5 lg:max-w-[560px]">
        {failed ? (
          <LoadFailed onRetry={retry} />
        ) : !data ? (
          <Skeleton className="h-[76px] w-full" />
        ) : (
          <>
            {data.hasPassword && (
              <PasswordInput id="current-password" label="Current password" value={current} onChange={setCurrent} shown={shown} onToggle={() => setShown((v) => !v)} autoComplete="current-password" error={errors.current} />
            )}
            <div>
              <PasswordInput
                id="new-password"
                label="New password"
                value={next}
                onChange={setNext}
                shown={shown}
                onToggle={() => setShown((v) => !v)}
                autoComplete="new-password"
                help="At least 8 characters. A short sentence is easy to remember."
                error={errors.next}
              />
              <StrengthMeter password={next} />
            </div>
            {data.hasPassword && (
              <p className="m-0 text-body-sm text-ink-muted">
                Forgot it?{" "}
                <Link href="/forgot-password" className="font-semibold text-ink-brand underline underline-offset-2">
                  Get a reset link by email
                </Link>
              </p>
            )}
          </>
        )}
      </div>
    </SettingsFrame>
  );
}

/* ---------------------------------------------------------- Appearance */

function ThemeSwatch({ pref }: { pref: ThemePreference }) {
  const light = <span className="flex h-full flex-col gap-1.5 bg-[#f5f6fa] p-2"><span className="h-1.5 w-3/4 rounded-full bg-[#dfe3ee]" /><span className="flex gap-1"><span className="h-5 flex-1 rounded bg-[#dfe3ee]" /><span className="h-5 flex-1 rounded bg-[#dfe3ee]" /></span><span className="h-1.5 w-1/3 rounded-full bg-[#ffb800]" /></span>;
  const dark = <span className="flex h-full flex-col gap-1.5 bg-[#0b1020] p-2"><span className="h-1.5 w-3/4 rounded-full bg-[#29304a]" /><span className="flex gap-1"><span className="h-5 flex-1 rounded bg-[#29304a]" /><span className="h-5 flex-1 rounded bg-[#29304a]" /></span><span className="h-1.5 w-1/3 rounded-full bg-[#ffb800]" /></span>;
  return (
    <span className="block h-[72px] overflow-hidden rounded-[var(--radius-md)] border border-line" aria-hidden>
      {pref === "light" ? light : pref === "dark" ? dark : <span className="grid h-full grid-cols-2">{light}{dark}</span>}
    </span>
  );
}

export function AppearanceSettings() {
  const device = useDeviceWord();
  const { preference, setPreference } = useTheme();
  const saver = useDataSaver();
  return (
    <SettingsFrame title="Appearance">
      <div className="flex flex-col gap-5 lg:max-w-[640px]">
        <Group title="Theme">
          <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-3 p-4">
            {(["light", "dark", "system"] as ThemePreference[]).map((pref) => {
              const on = preference === pref;
              return (
                <button
                  key={pref}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setPreference(pref)}
                  className={cn("flex flex-col gap-2 rounded-[var(--radius-md)] p-1 text-center text-body-sm", on ? "font-semibold text-ink ring-2 ring-[var(--ink-brand)]" : "text-ink-muted")}
                >
                  <ThemeSwatch pref={pref} />
                  {themeLabel(pref, device)}
                </button>
              );
            })}
          </div>
        </Group>
        <p className="m-0 px-1 text-caption text-ink-muted">Saved on this {device}. &quot;Same as {device}&quot; follows your {device}&apos;s light or dark setting.</p>
        <Group title="Data">
          <Row>
            <Switch
              label="Data saver"
              description={`Smaller photos, and posts with several photos show one until you tap. On by itself when your ${device}'s data saver is on.`}
              checked={saver}
              onChange={(e) => setDataSaver(e.target.checked)}
            />
          </Row>
        </Group>
      </div>
    </SettingsFrame>
  );
}

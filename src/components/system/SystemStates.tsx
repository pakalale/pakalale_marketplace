"use client";

import { useEffect, useState, useSyncExternalStore, type ElementType, type ReactNode } from "react";
import Link from "next/link";
import { MapPinOff, RotateCcw, TriangleAlert, WifiOff, Wrench } from "lucide-react";
import { Button } from "@/components/pk";
import { Icons } from "@/components/icons";
import Logo from "@/components/brand/Logo";
import { cn } from "@/lib/utils";
import { applyTheme } from "@/components/theme/ThemeProvider";
import { THEME_STORAGE_KEY } from "@/lib/theme";

/** 404, something went wrong, maintenance, and the offline bar. */

function Header({ signIn, centered }: { signIn?: boolean; centered?: boolean }) {
  return (
    <header className={cn("flex h-14 items-center border-b border-line bg-surface px-4 lg:h-16 lg:px-6", centered ? "justify-center" : "justify-between")}>
      <Link href="/" aria-label="Pakalale home" className="flex items-center">
        <Logo height={32} />
      </Link>
      {signIn && (
        <Link href="/login" className="flex min-h-11 items-center px-2 text-body font-semibold text-ink-brand">
          Sign in
        </Link>
      )}
    </header>
  );
}

function State({ icon: Icon, tone, eyebrow, title, children, actions }: { icon: ElementType; tone: "brand" | "danger" | "warning"; eyebrow?: string; title: string; children: ReactNode; actions: ReactNode }) {
  const circle = tone === "danger" ? "bg-danger-soft text-danger" : tone === "warning" ? "bg-warning-soft text-warning" : "bg-brand-soft text-ink-brand";
  return (
    <main className="flex flex-1 items-center justify-center px-6 py-12">
      <div className="flex w-full max-w-[400px] flex-col items-center text-center">
        <span className={cn("flex h-[72px] w-[72px] items-center justify-center rounded-full", circle)}>
          <Icon className="h-8 w-8" aria-hidden />
        </span>
        {eyebrow && <p className="mb-0 mt-4 text-caption text-ink-muted">{eyebrow}</p>}
        <h1 className={`mb-0 text-title text-ink ${eyebrow ? "mt-2" : "mt-4"}`}>{title}</h1>
        <div className="mb-6 mt-3 text-body text-ink-muted">{children}</div>
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:justify-center">{actions}</div>
      </div>
    </main>
  );
}

/** The page for an address that doesn't exist. `framed`: inside the app's own frame, which has its header. */
export function NotFoundView({ framed }: { framed?: boolean }) {
  return (
    <div className={cn("flex flex-col bg-bg", framed ? "min-h-[70dvh]" : "min-h-dvh")}>
      {!framed && <Header signIn />}
      <State
        icon={MapPinOff}
        tone="brand"
        eyebrow="Error 404"
        title="We can't find that page"
        actions={
          <>
            <Button variant="primary" size="lg" href="/">
              Go to the home feed
            </Button>
            <Button variant="secondary" size="lg" icon={Icons.search} href="/search">
              Search Pakalale
            </Button>
          </>
        }
      >
        The link may be old, or the product may have been removed by the shop.
      </State>
    </div>
  );
}

/**
 * Something broke while showing the page. The code is Next.js's digest for
 * server errors, which is in the server log next to the real error, so it's
 * only shown when there is one.
 */
export function ErrorView({ digest, onRetry }: { digest?: string; onRetry: () => void }) {
  // After a server error React rebuilds the page and the theme the head script
  // set is lost; put the saved one back (light / dark / same as phone).
  useEffect(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      const dark = saved === "dark" || ((saved === "system" || !saved) && window.matchMedia("(prefers-color-scheme: dark)").matches);
      applyTheme(dark ? "dark" : "light");
    } catch {
      /* storage blocked: stay light */
    }
  }, []);
  const code = digest ? digest.replace(/[^a-z0-9]/gi, "").slice(0, 8).toUpperCase().replace(/(.{4})(.{1,4})/, "$1-$2") : null;
  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <Header />
      <State
        icon={TriangleAlert}
        tone="danger"
        title="Something went wrong on our side"
        actions={
          <div className="flex w-full flex-col items-center gap-2">
            <Button variant="primary" size="lg" icon={RotateCcw} onClick={onRetry} block className="sm:w-64">
              Try again
            </Button>
            <Link href="/contact" className="flex min-h-11 items-center px-3 text-body font-semibold text-ink-brand">
              Contact help
            </Link>
            {code && <span className="rounded-[var(--radius-sm)] bg-fill-muted px-2 py-1 font-mono text-caption text-ink-muted">Code: {code}</span>}
          </div>
        }
      >
        It&apos;s not you. Try again in a moment.{code ? " If it keeps happening, tell us and quote the code below." : " If it keeps happening, tell us."}
      </State>
    </div>
  );
}

/**
 * Shown for every page while MAINTENANCE_MODE=1 (root layout). API routes keep
 * working, so nothing in progress is lost; only the screens are paused.
 */
export function MaintenanceView({ until }: { until?: string | null }) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <Header centered />
      <State
        icon={Wrench}
        tone="warning"
        title="We're making Pakalale better"
        actions={
          <Button variant="secondary" size="lg" icon={RotateCcw} onClick={() => window.location.reload()} block className="sm:w-96">
            Check again
          </Button>
        }
      >
        {until ? `We'll be back by ${until}.` : "We'll be back soon."} Your orders are safe.
      </State>
    </div>
  );
}

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** True while the phone has no connection. Assumed online on the server. */
export function useOnline() {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
}

/** A bar across the top while offline; what's on screen stays readable. */
export function OfflineBar() {
  const online = useOnline();
  const [still, setStill] = useState(false);
  if (online) return null;
  return (
    <div role="status" className="sticky top-0 z-[calc(var(--z-nav)+1)] flex items-center gap-3 bg-inverse px-4 py-2 text-body-sm text-on-inverse">
      <WifiOff className="h-5 w-5 flex-none" aria-hidden />
      <span className="flex-1">{still ? "Still offline. Check your data or Wi-Fi." : "You're offline. Showing what you saw last."}</span>
      <button
        type="button"
        // Reloading with no connection would swap this page for the offline page.
        onClick={() => (navigator.onLine ? window.location.reload() : setStill(true))}
        className="min-h-11 flex-none px-2 font-semibold"
      >
        Retry
      </button>
    </div>
  );
}

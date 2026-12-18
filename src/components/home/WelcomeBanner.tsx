"use client";

import { useSyncExternalStore } from "react";
import { Icons } from "@/components/icons";
import { Button } from "@/components/pk";

const KEY = "pakalale-welcome-dismissed";
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const read = () => localStorage.getItem(KEY) === "1";

/**
 * Logged-out home: there is no separate landing page (correction 7), so the
 * feed opens with this welcome. "Not now" hides it on this device.
 */
export function WelcomeBanner() {
  // Hidden during the server render, so it never flashes for people who closed it.
  const dismissed = useSyncExternalStore(subscribe, read, () => true);
  if (dismissed) return null;

  const dismiss = () => {
    localStorage.setItem(KEY, "1");
    listeners.forEach((fn) => fn());
  };

  return (
    <section className="pk-anim-fade mx-4 flex gap-3 rounded-[var(--radius-lg)] bg-brand-soft p-4 lg:mx-0 lg:border lg:border-line lg:bg-surface lg:p-5" aria-labelledby="welcome-title">
      <Icons.shop className="pk-ico mt-0.5 flex-none text-ink-brand lg:hidden" aria-hidden />
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1 lg:gap-2">
          <h2 id="welcome-title" className="m-0 text-body font-semibold text-ink lg:text-title lg:font-bold">
            Lusaka&rsquo;s markets in one feed
          </h2>
          <p className="m-0 text-body-sm text-ink lg:text-body lg:text-ink-muted">
            See what shops have today, order it here and pay cash when you collect.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button href="/signup" variant="brand">
            Create account
          </Button>
          <Button href="/how-it-works" variant="secondary">
            How it works
          </Button>
          <Button variant="ghost" onClick={dismiss}>
            Not now
          </Button>
        </div>
      </div>
    </section>
  );
}

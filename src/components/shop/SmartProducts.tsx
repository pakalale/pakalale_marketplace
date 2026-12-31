"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Eye, Package, Search, Tag } from "lucide-react";
import { useKept } from "@/lib/pageMemory";
import { Icons } from "@/components/icons";
import { Banner, Button, EmptyState, IconButton, ShellColumns, Skeleton } from "@/components/pk";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { ShopDesktopBar } from "./ShopHome";
import { useOwnShop } from "./useOwnShop";

type IdeaKind = "restock" | "soldout" | "promote" | "search";

interface Idea {
  id: string;
  kind: IdeaKind;
  title: string;
  text: string;
  action: { label: string; href: string };
}

const LOOK: Record<IdeaKind, { icon: typeof Package; tint: string }> = {
  restock: { icon: Package, tint: "bg-warning-soft text-warning" },
  soldout: { icon: Eye, tint: "bg-brand-soft text-ink-brand" },
  promote: { icon: Tag, tint: "bg-warning-soft text-warning" },
  search: { icon: Search, tint: "bg-info-soft text-info" },
};

/*
 * "Not now" hides an idea on this device for a week; if it still holds after
 * that, it comes back. Kept in localStorage: it's a nudge, not a record.
 */
const KEY = "pakalale-smart-hidden";
const WEEK = 7 * 86_400_000;
const listeners = new Set<() => void>();
let snapshot: string | null = null;

function readHidden(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

function hide(id: string) {
  const now = Date.now();
  const kept = Object.fromEntries(Object.entries(readHidden()).filter(([, until]) => until > now));
  kept[id] = now + WEEK;
  localStorage.setItem(KEY, JSON.stringify(kept));
  snapshot = null;
  listeners.forEach((l) => l());
}

function expireHidden() {
  const now = Date.now();
  const current = readHidden();
  const kept = Object.fromEntries(Object.entries(current).filter(([, until]) => until > now));
  if (Object.keys(current).length === Object.keys(kept).length) return;
  const next = JSON.stringify(kept);
  localStorage.setItem(KEY, next);
  snapshot = next;
  listeners.forEach((l) => l());
}

function useHidden() {
  const raw = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => (snapshot ??= localStorage.getItem(KEY) ?? "{}"),
    () => "{}",
  );
  return raw;
}

function isHidden(raw: string, id: string) {
  try {
    const until = (JSON.parse(raw) as Record<string, number>)[id];
    return typeof until === "number";
  } catch {
    return false;
  }
}

/** Smart products (Phase 5e): what to restock, promote or add, from the shop's own numbers. */
export function SmartProducts() {
  const user = useAuthStore((s) => s.user);
  const shop = useOwnShop(user?.id);
  const [ideas, setIdeas] = useKept<Idea[] | null>("smart-products", null);
  const [state, setState] = useState<"loading" | "ready" | "error" | "none">(ideas ? "ready" : "loading");
  const [attempt, setAttempt] = useState(0);
  const hidden = useHidden();

  useEffect(() => {
    const now = Date.now();
    let entries: Record<string, number>;
    try {
      entries = JSON.parse(hidden) as Record<string, number>;
    } catch {
      entries = {};
    }
    if (Object.values(entries).some((until) => until <= now)) {
      expireHidden();
      return;
    }
    const nextExpiry = Object.values(entries).sort((a, b) => a - b)[0];
    if (nextExpiry === undefined) return;
    const timer = window.setTimeout(expireHidden, Math.max(0, nextExpiry - Date.now() + 1));
    const onVisible = () => document.visibilityState === "visible" && expireHidden();
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [hidden]);

  useEffect(() => {
    let active = true;
    fetch("/api/shop/smart-products", { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 404) return "none" as const;
        if (!r.ok) throw new Error("smart");
        return (await r.json()) as { ideas: Idea[] };
      })
      .then((d) => {
        if (!active) return;
        if (d === "none") return setState("none");
        setIdeas(d.ideas);
        setState("ready");
      })
      .catch(() => active && setState((s) => (s === "ready" ? s : "error")));
    return () => {
      active = false;
    };
  }, [attempt, setIdeas]);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  const shown = (ideas ?? []).filter((i) => !isHidden(hidden, i.id));
  const set = (ideas?.length ?? 0) - shown.length;

  let body;
  if (state === "none") {
    body = (
      <EmptyState icon={Icons.shop} title="Open your shop" action={<Button variant="primary" href="/shop/open">Open my shop</Button>}>
        Ideas start once you have products and buyers.
      </EmptyState>
    );
  } else if (state === "error") {
    body = (
      <Banner tone="danger" title="Your ideas didn't load" actions={<Button size="sm" onClick={() => { setState("loading"); reload(); }}>Try again</Button>}>
        Check your connection, then try again.
      </Banner>
    );
  } else if (!ideas) {
    body = (
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading ideas">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[136px] rounded-[var(--radius-lg)]" />
        ))}
      </div>
    );
  } else if (!shown.length) {
    body = (
      <EmptyState icon={Icons.smartProducts} title="Nothing to do right now" action={<Button href="/shop/products">See your products</Button>}>
        {set ? "You've set the other ideas aside for this week. " : ""}New ideas show up as you sell and buyers search near you.
      </EmptyState>
    );
  } else {
    body = (
      <ul className="m-0 grid list-none gap-3 p-0 lg:grid-cols-2 lg:gap-4">
        {shown.map((idea) => {
          const look = LOOK[idea.kind];
          return (
            <li key={idea.id} className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4">
              <div className="flex items-start gap-3">
                <span className={cn("grid size-10 flex-none place-items-center rounded-[var(--radius-md)]", look.tint)}>
                  <look.icon className="pk-ico" aria-hidden />
                </span>
                <div className="flex min-w-0 flex-col gap-1">
                  <h2 className="m-0 text-body font-semibold text-ink [overflow-wrap:anywhere]">{idea.title}</h2>
                  <p className="m-0 text-body-sm text-ink-muted">{idea.text}</p>
                </div>
              </div>
              <div className="mt-auto flex items-center justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => hide(idea.id)}>
                  Not now
                </Button>
                <Button size="sm" href={idea.action.href}>
                  {idea.action.label}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <>
      <header className="pk-topbar pk-topbar-back pk-shell-mobile-only">
        <IconButton icon={Icons.back} label="Back to My shop" href="/shop/my-shop" />
        <h1 className="pk-topbar-title">Smart products</h1>
      </header>
      <ShopDesktopBar shop={shop} />
      <ShellColumns wide className="lg:pt-6">
        <div className="flex flex-col gap-3 px-4 pb-8 pt-3 lg:gap-4 lg:px-0 lg:pt-0">
          <div className="flex flex-col gap-1">
            <h1 className="m-0 hidden text-headline text-ink lg:block">Smart products</h1>
            <p className="m-0 text-body-sm text-ink-muted">Ideas from your sales, stock and what buyers search for nearby.</p>
          </div>
          {body}
        </div>
      </ShellColumns>
    </>
  );
}

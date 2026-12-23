"use client";

import { useCallback, useEffect, useState } from "react";
import { Check } from "lucide-react";
import { useKept } from "@/lib/pageMemory";
import { Icons } from "@/components/icons";
import { Banner, Button, EmptyState, IconButton, ShellColumns, Skeleton, StatusPill } from "@/components/pk";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { ShopDesktopBar } from "./ShopHome";
import { useOwnShop } from "./useOwnShop";

export interface SetupStep {
  key: "profile" | "location" | "hours" | "products" | "verify" | "promotion";
  label: string;
  done: boolean;
  detail: string | null;
  href: string;
}

export interface SetupData {
  firstName: string;
  steps: SetupStep[];
}

/** The line under each step: what's there when done, why it matters when not. */
function stepText(s: SetupStep) {
  if (s.done) {
    if (s.key === "verify") return "Verified";
    return s.detail ?? "Done";
  }
  switch (s.key) {
    case "profile":
      return "Add a logo and a cover photo";
    case "location":
      return "Pin your shop on the map";
    case "hours":
      return "Tell buyers when you're open";
    case "products":
      return s.detail ? `${s.detail} so far` : "Buyers need something to order";
    case "verify":
      return s.detail === "Being checked" ? "We're checking your photos" : "Buyers trust shops with the blue tick";
    case "promotion":
      return "Put a lower price in front of nearby buyers";
  }
}

/** Load the checklist; the setup page and the verify page's rail share it. */
export function useSetup() {
  const [data, setData] = useKept<SetupData | null>("shop-setup", null);
  const [state, setState] = useState<"loading" | "ready" | "error" | "none">(data ? "ready" : "loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    fetch("/api/shop/setup", { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 404) return "none" as const;
        if (!r.ok) throw new Error("setup");
        return (await r.json()) as SetupData;
      })
      .then((d) => {
        if (!active) return;
        if (d === "none") return setState("none");
        setData(d);
        setState("ready");
      })
      .catch(() => active && setState((s) => (s === "ready" ? s : "error")));
    return () => {
      active = false;
    };
  }, [attempt, setData]);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { data, state, setState, reload };
}

export function SetupProgress({ done, total }: { done: number; total: number }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="h-2 overflow-hidden rounded-full bg-fill-muted" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="Setup progress">
        <div className="h-full rounded-full bg-success" style={{ width: `${(done / total) * 100}%` }} />
      </div>
      <span className="text-caption text-ink-muted">
        {done} of {total} done
      </span>
    </div>
  );
}

/** The six steps. The first one left gets the one yellow button; the rest are plain. */
// compact is the side rail next to another task, which owns the yellow button.
export function SetupList({ steps, compact }: { steps: SetupStep[]; compact?: boolean }) {
  const next = steps.find((s) => !s.done && !(s.key === "verify" && s.detail === "Being checked"));
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {steps.map((s, i) => {
        const checking = s.key === "verify" && !s.done && s.detail === "Being checked";
        return (
          <li key={s.key} className={cn("flex items-center gap-3 py-3", i > 0 && "border-t border-line")}>
            {s.done ? (
              <span className="grid size-6 flex-none place-items-center rounded-full bg-success text-white" aria-hidden>
                <Check className="size-4" strokeWidth={3} />
              </span>
            ) : (
              <span className="size-6 flex-none rounded-full border-2 border-line-strong" aria-hidden />
            )}
            <span className="flex min-w-0 flex-1 flex-col">
              <span className={`text-body ${s.done ? "text-ink-muted line-through" : "font-medium text-ink"}`}>
                {s.label}
                <span className="sr-only">{s.done ? ", done" : ", not done yet"}</span>
              </span>
              <span className={`text-ink-muted ${compact ? "text-caption" : "text-body-sm"}`}>{stepText(s)}</span>
            </span>
            {checking ? (
              <StatusPill tone="warning" className="flex-none">
                In review
              </StatusPill>
            ) : (
              !s.done && (
                <Button size="sm" variant={s === next && !compact ? "primary" : "secondary"} href={s.href} className="flex-none">
                  Start
                  <span className="sr-only">: {s.label}</span>
                </Button>
              )
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Finish setting up (Phase 5f): the six steps to a complete shop. */
export function ShopSetup() {
  const user = useAuthStore((s) => s.user);
  const shop = useOwnShop(user?.id);
  const { data, state, setState, reload } = useSetup();

  let body;
  if (state === "none") {
    body = (
      <EmptyState icon={Icons.shop} title="Open your shop" action={<Button variant="primary" href="/shop/open">Open my shop</Button>}>
        Add your shop&rsquo;s name and market first.
      </EmptyState>
    );
  } else if (state === "error") {
    body = (
      <Banner tone="danger" title="Your checklist didn't load" actions={<Button size="sm" onClick={() => { setState("loading"); reload(); }}>Try again</Button>}>
        Check your connection, then try again.
      </Banner>
    );
  } else if (!data) {
    body = (
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading your checklist">
        <Skeleton className="h-[140px] rounded-[var(--radius-lg)]" />
        <Skeleton className="h-[380px] rounded-[var(--radius-lg)]" />
      </div>
    );
  } else {
    const done = data.steps.filter((s) => s.done).length;
    const total = data.steps.length;
    const left = total - done;
    const name = data.firstName || "there";
    body = (
      <>
        <section className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4" aria-labelledby="setup-heading">
          <h2 id="setup-heading" className="m-0 text-title text-ink">
            {left === 0 ? `All set, ${name}` : left <= 2 ? `Almost there, ${name}` : `Let's get your shop ready, ${name}`}
          </h2>
          <SetupProgress done={done} total={total} />
          <p className="m-0 text-body-sm text-ink-muted">{left === 0 ? "Every step is done. Buyers see a complete shop." : left === 1 ? "One step left." : `${left} steps left.`}</p>
        </section>
        <section className="rounded-[var(--radius-lg)] border border-line bg-surface px-4 py-1" aria-label="Steps">
          <SetupList steps={data.steps} />
        </section>
      </>
    );
  }

  return (
    <>
      <header className="pk-topbar pk-topbar-back pk-shell-mobile-only">
        <IconButton icon={Icons.back} label="Back to My shop" href="/shop/my-shop" />
        <h1 className="pk-topbar-title">Finish setting up</h1>
      </header>
      <ShopDesktopBar shop={shop} />
      <ShellColumns className="lg:pt-6">
        <div className="mx-auto flex w-full max-w-[640px] flex-col gap-3 px-4 pb-8 pt-3 lg:gap-4 lg:px-0 lg:pt-0">
          <h1 className="m-0 hidden text-headline text-ink lg:block">Finish setting up</h1>
          {body}
        </div>
      </ShellColumns>
    </>
  );
}

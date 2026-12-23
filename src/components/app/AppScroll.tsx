"use client";

import { Loader2 } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { Fragment, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { APP_SCROLL_ID, appScroller, isFormPage, pageScrollTop, scrollPageTo } from "@/lib/appScroll";
import { expirePages, joinPageMemory } from "@/lib/pageMemory";
import { cn } from "@/lib/utils";

/**
 * The one place the app scrolls on phones and tablets (see lib/appScroll). It sits
 * in the root layout, so every page gets it: the document never moves, the end of
 * a page doesn't stretch, and each page keeps its own scroll position.
 */
export function AppScroll({ children, floating }: { children: ReactNode; floating?: ReactNode }) {
  const area = useRef<HTMLDivElement>(null);
  const [round, setRound] = useState(0);
  // Pages start again from what they were showing (pageMemory) and load fresh data.
  const refresh = useCallback(() => {
    expirePages();
    setRound((n) => n + 1);
  }, []);
  return (
    <div className="app-scroll-clip">
      <PullToRefresh area={area} onRefresh={refresh} />
      <div id={APP_SCROLL_ID} ref={area} className="app-scroll">
        <Fragment key={round}>{children}</Fragment>
        {/* Cards over the page sit inside the area, so a swipe that starts on one still scrolls. */}
        <div className="app-float">{floating}</div>
      </div>
      {/* After the page, so its effect runs after Next's own scroll to the top. */}
      <Suspense fallback={null}>
        <ScrollMemory />
      </Suspense>
    </div>
  );
}

/* ---------------------------------------------------------- Scroll memory */

const spots = new Map<string, number>();
const MAX_SPOTS = 150;
joinPageMemory({ forget: () => spots.clear() });

function saveSpot(key: string, top: number) {
  spots.delete(key);
  spots.set(key, top);
  if (spots.size > MAX_SPOTS) spots.delete(spots.keys().next().value as string);
}

/** Browsers only remember where the document was, so the app remembers for itself. */
function ScrollMemory() {
  const pathname = usePathname() ?? "/";
  const search = useSearchParams().toString();
  const here = search ? `${pathname}?${search}` : pathname;
  const last = useRef<{ here: string; pathname: string } | null>(null);
  const wentBackTo = useRef<string | null>(null);
  const settling = useRef<(() => void) | null>(null);

  useEffect(() => {
    const onScroll = () => {
      if (!settling.current && last.current) saveSpot(last.current.here, pageScrollTop());
    };
    const onPop = () => {
      const q = new URLSearchParams(window.location.search).toString();
      wentBackTo.current = q ? `${window.location.pathname}?${q}` : window.location.pathname;
    };
    const area = document.getElementById(APP_SCROLL_ID);
    area?.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("popstate", onPop);
    return () => {
      area?.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("popstate", onPop);
      settling.current?.();
    };
  }, []);

  useLayoutEffect(() => {
    const before = last.current;
    if (before?.here === here) return;
    const back = wentBackTo.current === here;
    wentBackTo.current = null;
    last.current = { here, pathname };
    settling.current?.();

    const area = document.getElementById(APP_SCROLL_ID);
    const seen = spots.has(here);
    // Cards that were already on screen shouldn't float in again.
    area?.toggleAttribute("data-revisit", seen);
    if (!before) return saveSpot(here, pageScrollTop());
    // A tab or filter on the same page: the page (or Next) decides.
    if (before.pathname === pathname && !back) return saveSpot(here, pageScrollTop());
    if (window.location.hash) return;

    const target = isFormPage(pathname) ? 0 : spots.get(here) ?? 0;
    saveSpot(here, target);
    scrollPageTo(target);
    if (target === 0) return;

    // The page may still be growing to its old height; keep going until it gets
    // there, or until the person scrolls by themselves.
    let frame = 0;
    const giveUp = performance.now() + 3000;
    const stop = () => {
      cancelAnimationFrame(frame);
      for (const type of ["touchstart", "wheel", "keydown", "pointerdown"]) window.removeEventListener(type, stop);
      settling.current = null;
    };
    let steady = 0;
    const settle = () => {
      if (Math.abs(pageScrollTop() - target) > 1) {
        scrollPageTo(target);
        steady = 0;
      } else steady++;
      if (steady > 10 || performance.now() > giveUp) stop();
      else frame = requestAnimationFrame(settle);
    };
    settling.current = stop;
    for (const type of ["touchstart", "wheel", "keydown", "pointerdown"]) window.addEventListener(type, stop, { passive: true });
    frame = requestAnimationFrame(settle);
  }, [here, pathname]);

  return null;
}

/* -------------------------------------------------------- Pull to refresh */

const PULL_START = 12;
const PULL_ENOUGH = 72;

/** False when the finger is on something that handles its own drags: a dialog, a map, a list scrolled down. */
function canPullFrom(target: EventTarget | null, area: HTMLElement) {
  for (let el = target instanceof Element ? target : null; el && el !== area; el = el.parentElement) {
    if (el.getAttribute("role") === "dialog" || el.classList.contains("leaflet-container")) return false;
    if (el.scrollTop > 0) return false;
    if (getComputedStyle(el).position === "fixed") return false;
  }
  return true;
}

/**
 * Stopping the page from stretching also turns off the browser's own pull to
 * refresh, so the app has one: pull down at the top of a page and let go.
 */
function PullToRefresh({ area, onRefresh }: { area: React.RefObject<HTMLDivElement | null>; onRefresh: () => void }) {
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    let start: { x: number; y: number } | null = null;
    let amount = 0;
    let timer = 0;

    const reset = () => {
      start = null;
      if (amount) setPull(0);
      amount = 0;
    };
    const onStart = (e: TouchEvent) => {
      start = null;
      const typing = document.activeElement?.matches("input, textarea, select, [contenteditable=true]");
      if (e.touches.length !== 1 || !appScroller() || el.scrollTop > 0 || typing || isFormPage(window.location.pathname) || !canPullFrom(e.target, el)) return;
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const down = e.touches[0].clientY - start.y;
      const across = Math.abs(e.touches[0].clientX - start.x);
      // Swiping a strip sideways, or scrolling down the page, is not a pull.
      if (el.scrollTop > 0 || (!amount && (across > Math.abs(down) || down < -PULL_START))) return reset();
      if (down <= PULL_START) {
        if (amount) setPull(0);
        amount = 0;
        return;
      }
      amount = Math.min(PULL_ENOUGH + 16, (down - PULL_START) * 0.5);
      setPull(amount);
    };
    const onEnd = () => {
      const enough = amount >= PULL_ENOUGH;
      reset();
      if (!enough) return;
      setBusy(true);
      onRefresh();
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setBusy(false), 900);
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: true });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", reset);
    return () => {
      window.clearTimeout(timer);
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", reset);
    };
  }, [area, onRefresh]);

  const y = busy ? PULL_ENOUGH : pull;
  return (
    <div className="app-pull" style={{ transform: `translate(-50%, ${y}px)`, opacity: Math.min(1, y / 40) }} data-pulling={pull > 0 || undefined} role="status">
      {busy && <span className="sr-only">Refreshing</span>}
      <Loader2 className={cn("size-5", busy && "animate-spin")} style={busy ? undefined : { transform: `rotate(${pull * 4}deg)` }} aria-hidden />
    </div>
  );
}

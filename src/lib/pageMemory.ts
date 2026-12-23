"use client";

import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { useAuthStore } from "@/store/authStore";
import { useChatStore } from "@/store/chatStore";
import { useNotificationStore } from "@/store/notificationStore";
import { useOrderStore } from "@/store/orderStore";

/**
 * What pages were showing, kept in memory while the app is open. A page that is
 * opened again starts from here instead of from placeholders, then loads fresh
 * data quietly. Nothing is written to the phone, and it is all dropped when the
 * signed-in person changes.
 */
const kept = new Map<string, unknown>();
const MAX_KEPT = 150;
// Goes up each time the memory is cleared, so a page still open from before
// can't put the last person's data back.
let era = 0;

const onForget = new Set<() => void>();
const onRefresh = new Set<() => void>();

/** For other in-memory caches: `forget` runs when the person changes, `refresh` when someone pulls to refresh. */
export function joinPageMemory(cache: { forget: () => void; refresh?: () => void }) {
  onForget.add(cache.forget);
  if (cache.refresh) onRefresh.add(cache.refresh);
}

export function forgetPages() {
  era++;
  kept.clear();
  onForget.forEach((run) => run());
}

/** Make the next load of everything go to the server; what is on screen stays until it answers. */
export function expirePages() {
  onRefresh.forEach((run) => run());
}

/** Change what several pages remember, e.g. take a deleted post out of every feed. */
export function updateKept<T>(prefix: string, change: (value: T) => T) {
  for (const [key, value] of kept) if (key.startsWith(prefix)) kept.set(key, change(value as T));
}

/** Drop one entry, for something that was just deleted. */
export function forgetKept(key: string) {
  kept.delete(key);
}

if (typeof window !== "undefined") {
  useAuthStore.subscribe((now, before) => {
    if (now.user?.id === before.user?.id) return;
    forgetPages();
    useNotificationStore.getState().setUnreadCount(0);
    useChatStore.getState().setTotalUnread(0);
    useOrderStore.getState().setActiveOrderCount(0);
  });
}

interface Slot<T> {
  key: string;
  era: number;
  value: T;
  /** False while `value` is only a starting value, or left over from another key. */
  known: boolean;
}

/**
 * useState that remembers its value under `key` between visits to a page.
 * The third result says whether the value was really loaded (now or on an
 * earlier visit): show placeholders only while it is false. With `carry`, a new
 * key keeps showing the old value until its own arrives.
 */
export function useKept<T>(key: string, initial: T, { carry = false }: { carry?: boolean } = {}): [T, Dispatch<SetStateAction<T>>, boolean] {
  const read = (fallback: T): Slot<T> => (kept.has(key) ? { key, era, value: kept.get(key) as T, known: true } : { key, era, value: fallback, known: false });
  const [slot, setSlot] = useState<Slot<T>>(() => read(initial));
  // Changed while rendering, so another key's value never shows for a frame.
  let shown = slot;
  if (slot.key !== key) {
    shown = read(carry ? slot.value : initial);
    setSlot(shown);
  }

  useEffect(() => {
    if (!slot.known || slot.era !== era) return;
    // Put back at the end, so the pages used longest ago are dropped first.
    kept.delete(slot.key);
    kept.set(slot.key, slot.value);
    if (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value as string);
  }, [slot]);

  const setValue = useCallback((next: SetStateAction<T>) => {
    setSlot((s) => {
      const value = typeof next === "function" ? (next as (prev: T) => T)(s.value) : next;
      return s.known && Object.is(value, s.value) ? s : { ...s, value, known: true };
    });
  }, []);

  return [shown.value, setValue, shown.known];
}

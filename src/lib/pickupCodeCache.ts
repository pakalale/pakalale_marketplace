"use client";

import { joinPageMemory } from "@/lib/pageMemory";

const PREFIX = "pakalale:pickup-code:";
const CODE_RE = /^\d{4}$/;

export function getCachedPickupCode(orderId: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.sessionStorage.getItem(`${PREFIX}${orderId}`);
    return value && CODE_RE.test(value) ? value : null;
  } catch {
    return null;
  }
}

export function setCachedPickupCode(orderId: string, code: string): void {
  if (typeof window === "undefined" || !CODE_RE.test(code)) return;
  try {
    window.sessionStorage.setItem(`${PREFIX}${orderId}`, code);
  } catch {
    // Private browsing or disabled storage; in-memory state still shows the code.
  }
}

export function clearCachedPickupCode(orderId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(`${PREFIX}${orderId}`);
  } catch {
    // Ignore storage access errors.
  }
}

function clearAllPickupCodes(): void {
  if (typeof window === "undefined") return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const key = window.sessionStorage.key(i);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    for (const key of keys) window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage access errors.
  }
}

if (typeof window !== "undefined") {
  joinPageMemory({ forget: clearAllPickupCodes });
}

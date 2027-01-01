"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { formatMoney } from "@/lib/format";
import { productHref } from "@/lib/productLink";
import type { CartCheck, CheckedShop, CollectDay, LineState } from "@/lib/checkout";
import { useHydrated } from "@/hooks/useHydrated";
import { useCartStore, type CartItem } from "@/store/cartStore";

export const keyOf = (line: { productId: string; variantId?: string | null }) => `${line.productId}:${line.variantId ?? ""}`;

/** One cart line as the cart and checkout show it: the stored line, corrected by the server's check. */
export interface ViewLine {
  key: string;
  productId: string;
  variantId: string | null;
  name: string;
  href: string;
  photo: string | null;
  price: number;
  quantity: number;
  stock: number;
  /** Sold without a stock count (a service): show no number. */
  uncounted: boolean;
  variantLabel: string | null;
  /** "Brown · Size 40". */
  variantText: string | null;
  state: LineState;
  /** What we changed and why: "We changed it from 2 to 1". */
  note: string | null;
  hasOptions: boolean;
  /** Ordered at checkout; sold-out and unavailable lines stay in the cart but aren't. */
  included: boolean;
}

export interface ViewShop {
  id: string;
  name: string;
  logo: string | null;
  verified: boolean;
  marketName: string | null;
  address: string | null;
  statusLabel: string | null;
  today: string | null;
  /** When it opens next, if it is closed now. */
  opensAt: string | null;
  trading: boolean;
  reason: string | null;
  lines: ViewLine[];
  included: ViewLine[];
  subtotal: number;
  itemCount: number;
}

type Status = "loading" | "ready" | "error";

/**
 * The cart, checked against the products as they are now (B5). The check runs
 * when the page opens, when lines are added or removed, and when the person
 * comes back to the tab. Changes are applied to the stored cart and explained
 * on the line; nothing changes without a note.
 */
export function useCartCheck() {
  const mounted = useHydrated();
  const items = useCartStore((s) => s.items);
  const applyCheck = useCartStore((s) => s.applyCheck);
  const [result, setResult] = useState<{ sig: string; check: CartCheck } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [attempt, setAttempt] = useState(0);

  const lines = useMemo(() => (mounted ? items : []), [mounted, items]);
  // Which lines are in the cart; quantities change locally without a new check.
  const sig = useMemo(() => lines.map(keyOf).sort().join("|"), [lines]);

  useEffect(() => {
    const refresh = () => document.visibilityState === "visible" && setAttempt((n) => n + 1);
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, []);

  useEffect(() => {
    if (!sig) return;
    let active = true;
    const current = useCartStore.getState().items;
    fetch("/api/cart/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lines: current.map((l) => ({ productId: l.productId, variantId: l.variantId ?? null, quantity: l.quantity })) }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((check: CartCheck) => {
        if (!active) return;
        const found: Record<string, string> = {};
        const updates: Parameters<typeof applyCheck>[0] = [];
        for (const c of check.lines) {
          const stored = current.find((l) => keyOf(l) === c.key);
          if (!stored || (c.state !== "ok" && c.state !== "reduced")) continue;
          const said: string[] = [];
          if (c.state === "reduced" && stored.quantity > c.quantity) said.push(`We changed it from ${stored.quantity} to ${c.quantity}`);
          if (Math.round(stored.price * 100) !== Math.round(c.price * 100)) said.push(`The price changed from ${formatMoney(stored.price)}`);
          if (said.length) found[c.key] = said.join(". ");
          updates.push({ productId: c.productId, variantId: c.variantId, price: c.price, stock: c.stock, quantity: c.state === "reduced" ? c.quantity : undefined });
        }
        applyCheck(updates);
        // Earlier notes stay until the person leaves the page.
        setNotes((old) => ({ ...old, ...found }));
        setResult({ sig, check });
        setFailed(null);
      })
      .catch(() => active && setFailed(sig));
    return () => {
      active = false;
    };
  }, [sig, attempt, applyCheck]);

  const check = result?.check ?? null;
  const status: Status = !mounted ? "loading" : failed === sig ? "error" : result?.sig === sig ? "ready" : result ? "ready" : "loading";
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const shops = useMemo(() => groupByShop(lines, check, notes), [lines, check, notes]);
  const included = shops.flatMap((s) => s.included);
  const changedCount = shops.reduce((n, s) => n + s.lines.filter((l) => l.note || (l.state !== "ok" && l.state !== "reduced")).length, 0);

  return {
    mounted,
    status,
    retry,
    shops,
    /** Lines that will be ordered. */
    included,
    itemCount: included.reduce((n, l) => n + l.quantity, 0),
    total: included.reduce((n, l) => n + l.price * l.quantity, 0),
    /** Shops with something to order: one pickup each. */
    pickups: shops.filter((s) => s.included.length > 0),
    changedCount,
    collectDays: (check?.collectDays ?? []) as CollectDay[],
    checked: Boolean(check),
  };
}

function groupByShop(items: CartItem[], check: CartCheck | null, notes: Record<string, string>): ViewShop[] {
  const shopInfo = new Map<string, CheckedShop>((check?.shops ?? []).map((s) => [s.id, s]));
  const checked = new Map((check?.lines ?? []).map((l) => [l.key, l]));
  const groups = new Map<string, ViewShop>();
  for (const item of items) {
    const key = keyOf(item);
    const c = checked.get(key);
    const state: LineState = c?.state ?? "ok";
    const line: ViewLine = {
      key,
      productId: item.productId,
      variantId: item.variantId ?? null,
      name: c?.name || item.name,
      href: productHref({ id: item.productId, slug: c?.slug ?? null }),
      photo: c?.photo ?? item.image ?? null,
      price: item.price,
      quantity: item.quantity,
      stock: c ? c.stock : item.stock,
      uncounted: c ? c.uncounted : Boolean(item.uncounted),
      variantLabel: c?.variantLabel ?? item.variantLabel ?? null,
      variantText: c?.variantText ?? item.variantLabel ?? null,
      state,
      note: notes[key] ?? null,
      hasOptions: c?.hasOptions ?? Boolean(item.variantId),
      included: state === "ok" || state === "reduced",
    };
    const info = shopInfo.get(item.shopId);
    const group =
      groups.get(item.shopId) ??
      ({
        id: item.shopId,
        name: info?.name ?? item.shopName ?? "Shop",
        logo: info?.logo ?? null,
        verified: info?.verified ?? false,
        marketName: info?.market?.name ?? null,
        address: info?.address ?? null,
        statusLabel: info?.status?.label ?? null,
        today: info?.today ?? null,
        opensAt: info?.opensAt ?? null,
        trading: info?.trading ?? true,
        reason: info?.reason ?? null,
        lines: [],
        included: [],
        subtotal: 0,
        itemCount: 0,
      } satisfies ViewShop);
    group.lines.push(line);
    if (line.included) {
      group.included.push(line);
      group.subtotal += line.price * line.quantity;
      group.itemCount += line.quantity;
    }
    groups.set(item.shopId, group);
  }
  return [...groups.values()];
}

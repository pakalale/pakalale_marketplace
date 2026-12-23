"use client";

import { useEffect, useState } from "react";
import { joinPageMemory } from "@/lib/pageMemory";

export interface OwnShopInfo {
  id: string;
  name: string;
  logo: string | null;
  verified: boolean;
  status: string;
  marketName: string | null;
}

// One request per visit: the name and logo rarely change while you work.
let cached: OwnShopInfo | null | undefined;
let request: Promise<OwnShopInfo | null> | null = null;

function load() {
  request ??= fetch("/api/shop/me")
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error("shop"))))
    .then((d: { shop: OwnShopInfo | null }) => (cached = d.shop))
    .catch(() => {
      request = null;
      return null;
    });
  return request;
}

/** Forget the cached shop, after the owner renames it or changes the logo. */
export function refreshOwnShop() {
  cached = undefined;
  request = null;
}

// Without this the next person to sign in on this phone saw the last one's shop.
joinPageMemory({ forget: refreshOwnShop, refresh: () => (request = null) });

/** The signed-in owner's shop: undefined while loading, null when there is none. */
export function useOwnShop(userId: string | undefined) {
  const [shop, setShop] = useState<OwnShopInfo | null | undefined>(cached);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    void load().then((s) => active && setShop(s));
    return () => {
      active = false;
    };
  }, [userId]);
  return shop;
}

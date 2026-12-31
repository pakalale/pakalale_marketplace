"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ProductData } from "@/hooks/useApi";
import type { DiscoverProduct } from "@/lib/discover";
import { useAuthStore } from "@/store/authStore";

interface WishlistState {
  items: ProductData[];
  /** The account these hearts were last synced with; null for a guest's own. */
  syncedFor: string | null;
  toggle: (product: ProductData) => boolean;
  remove: (productId: string) => void;
  /** Replace the hearts with the account's saved products. */
  setFromServer: (userId: string, products: DiscoverProduct[]) => void;
  clearAccount: () => void;
}

/** The card shape the store keeps, from the server's saved products. */
export function savedItemFrom(p: DiscoverProduct): ProductData {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    price: p.price,
    originalPrice: p.wasPrice ?? undefined,
    images: p.photos,
    category: "",
    stock: p.stock,
    isService: p.isService,
    bookable: p.bookable,
    isAvailable: true,
    shopId: { id: p.shopId, name: p.shopName },
    views: 0,
    rating: p.rating ?? 0,
    reviews: p.reviewCount,
    createdAt: p.createdAt,
    updatedAt: p.createdAt,
  };
}

/** Signed-in buyers' hearts are kept on the account too (B12). */
function signedInCustomer() {
  const { user, isAuthenticated } = useAuthStore.getState();
  return isAuthenticated && user?.role === "customer" ? user.id : null;
}

export const useWishlistStore = create<WishlistState>()(
  persist(
    (set, get) => ({
      items: [],
      syncedFor: null,
      /** Returns true when the product was added. The heart answers at once; the account follows. */
      toggle: (product) => {
        const exists = get().items.some((item) => item.id === product.id);
        set((state) => ({
          items: exists
            ? state.items.filter((item) => item.id !== product.id)
            : [product, ...state.items],
        }));
        if (signedInCustomer()) {
          void fetch(`/api/customer/saved/products/${product.id}`, { method: exists ? "DELETE" : "POST" }).catch(() => undefined);
        }
        return !exists;
      },
      remove: (productId) => {
        set((state) => ({ items: state.items.filter((item) => item.id !== productId) }));
        if (signedInCustomer()) void fetch(`/api/customer/saved/products/${productId}`, { method: "DELETE" }).catch(() => undefined);
      },
      setFromServer: (userId, products) => set({ items: products.map(savedItemFrom), syncedFor: userId }),
      clearAccount: () => set({ items: [], syncedFor: null }),
    }),
    { name: "pakalale-wishlist" }
  )
);

/**
 * Keep the hearts in step with the account. The first time an account signs
 * in on this browser, hearts saved here are added to it; after that the
 * account's list is the one shown. Signing out takes the account's hearts away.
 */
export function useSavedSync() {
  const userId = useAuthStore((s) => (s.isAuthenticated && s.user?.role === "customer" ? s.user.id : null));
  useEffect(() => {
    const { syncedFor, items, setFromServer, clearAccount } = useWishlistStore.getState();
    if (!userId) {
      if (syncedFor) clearAccount();
      return;
    }
    let active = true;
    // Another account's hearts never move into this one.
    const local = syncedFor === null ? items.map((i) => i.id) : [];
    fetch("/api/customer/saved/products", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productIds: local }) })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { products: DiscoverProduct[] }) => active && setFromServer(userId, d.products))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [userId]);
}

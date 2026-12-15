"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

const KEEP = 12;

interface RecentlyViewedState {
  ids: string[];
  /** The product page calls this; the newest comes first. */
  viewed: (productId: string) => void;
}

/**
 * Products this browser opened lately, for the empty cart's "You looked at
 * these". Kept on the device only, like the cart.
 */
export const useRecentlyViewed = create<RecentlyViewedState>()(
  persist(
    (set) => ({
      ids: [],
      viewed: (productId) => set((state) => ({ ids: [productId, ...state.ids.filter((id) => id !== productId)].slice(0, KEEP) })),
    }),
    { name: "pakalale-recently-viewed" }
  )
);

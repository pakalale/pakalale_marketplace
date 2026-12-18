"use client";

import { create } from "zustand";

interface QuickViewState {
  /** The product's slug or id while the quick view is open. */
  productKey: string | null;
  open: (productKey: string) => void;
  close: () => void;
}

/**
 * Add on a product with options (colour, size) opens one quick view to choose
 * them, from any card or post. The frame mounts the one <QuickView>.
 */
export const useQuickView = create<QuickViewState>()((set) => ({
  productKey: null,
  open: (productKey) => set({ productKey }),
  close: () => set({ productKey: null }),
}));

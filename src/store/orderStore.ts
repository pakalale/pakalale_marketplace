"use client";

import { create } from "zustand";

interface OrderState {
  activeOrderCount: number;
  setActiveOrderCount: (count: number) => void;
}

export const useOrderStore = create<OrderState>((set) => ({
  activeOrderCount: 0,
  setActiveOrderCount: (count) => set({ activeOrderCount: Math.max(0, count) }),
}));

"use client";

import { create } from "zustand";

interface OpenOrderState {
  openCount: number;
  setOpenCount: (count: number) => void;
}

export const useOrderStore = create<OpenOrderState>((set) => ({
  openCount: 0,
  setOpenCount: (count) => set({ openCount: Math.max(0, count) }),
}));

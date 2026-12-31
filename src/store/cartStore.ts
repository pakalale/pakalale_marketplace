"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface CartItem {
  productId: string;
  name: string;
  image?: string;
  price: number;
  originalPrice?: number;
  quantity: number;
  stock: number;
  /** Sold without a stock count (a service), so the cart shows no number. */
  uncounted?: boolean;
  shopId: string;
  shopName?: string;
  /** The chosen version of a product with options ("Brown · 40"). */
  variantId?: string;
  variantLabel?: string;
}

/**
 * Which line an action means. Without a variant id it means every line of the
 * product, which is what the cart pages (written before variants) expect.
 */
const sameLine = (line: CartItem, productId: string, variantId?: string) =>
  line.productId === productId && (variantId === undefined || line.variantId === variantId);

interface CartState {
  items: CartItem[];
  addItem: (item: Omit<CartItem, "quantity">, quantity?: number) => void;
  removeItem: (productId: string, variantId?: string) => void;
  setQuantity: (productId: string, quantity: number, variantId?: string) => void;
  /** Apply the latest price and stock the server reported at checkout. */
  syncLine: (productId: string, current: { price: number; stock: number }, variantId?: string) => void;
  /**
   * Apply the server's check to exact lines (a line with no variant matches
   * only lines with no variant): today's price and stock, and the quantity
   * that can be bought when fewer are left.
   */
  applyCheck: (updates: { productId: string; variantId: string | null; price: number; stock: number; quantity?: number }[]) => void;
  /** Remove exact lines, such as the ones just ordered. */
  removeLines: (lines: { productId: string; variantId: string | null }[]) => void;
  clearCart: () => void;
  clearShop: (shopId: string) => void;
}

const exactLine = (line: CartItem, productId: string, variantId: string | null) =>
  line.productId === productId && (line.variantId ?? null) === variantId;

const clampQuantity = (quantity: number, stock: number) => {
  const max = stock > 0 ? stock : 1;
  return Math.max(1, Math.min(quantity, max));
};

export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      items: [],

      addItem: (item, quantity = 1) =>
        set((state) => {
          // Brown 40 and Navy 40 are two lines; the same choice again adds to its line.
          const isLine = (line: CartItem) => line.productId === item.productId && line.variantId === item.variantId;
          const existing = state.items.find(isLine);
          if (existing) {
            return {
              items: state.items.map((line) =>
                isLine(line)
                  ? { ...line, quantity: clampQuantity(line.quantity + quantity, line.stock) }
                  : line
              ),
            };
          }
          return {
            items: [...state.items, { ...item, quantity: clampQuantity(quantity, item.stock) }],
          };
        }),

      removeItem: (productId, variantId) =>
        set((state) => ({ items: state.items.filter((line) => !sameLine(line, productId, variantId)) })),

      setQuantity: (productId, quantity, variantId) =>
        set((state) => ({
          items: state.items
            .map((line) =>
              sameLine(line, productId, variantId)
                ? { ...line, quantity: clampQuantity(quantity, line.stock) }
                : line
            )
            .filter((line) => line.quantity > 0),
        })),

      syncLine: (productId, { price, stock }, variantId) =>
        set((state) => ({
          items: state.items.map((line) =>
            sameLine(line, productId, variantId)
              ? { ...line, price, stock, quantity: clampQuantity(line.quantity, stock) }
              : line
          ),
        })),

      applyCheck: (updates) =>
        set((state) => ({
          items: state.items.map((line) => {
            const u = updates.find((x) => exactLine(line, x.productId, x.variantId));
            if (!u) return line;
            return { ...line, price: u.price, stock: u.stock, quantity: u.quantity ?? line.quantity };
          }),
        })),

      removeLines: (lines) =>
        set((state) => ({ items: state.items.filter((line) => !lines.some((x) => exactLine(line, x.productId, x.variantId))) })),

      clearCart: () => set({ items: [] }),

      clearShop: (shopId) =>
        set((state) => ({ items: state.items.filter((line) => line.shopId !== shopId) })),
    }),
    {
      name: "pakalale-cart",
      partialize: (state) => ({ items: state.items }),
    }
  )
);

export const cartItemCount = (items: CartItem[]) =>
  items.reduce((total, line) => total + line.quantity, 0);

export const cartSubtotal = (items: CartItem[]) =>
  items.reduce((total, line) => total + line.price * line.quantity, 0);

"use client";

import { useRouter } from "next/navigation";
import { showToast } from "@/components/pk";
import { useAuthStore } from "@/store/authStore";
import { useCartStore, type CartItem } from "@/store/cartStore";
import { useQuickView } from "@/store/quickViewStore";

/** What Add needs to know about a product, from a card, a post or the product page. */
export interface AddableProduct {
  id: string;
  slug?: string | null;
  name: string;
  price: number;
  wasPrice?: number | null;
  photo?: string | null;
  stock: number;
  isService?: boolean;
  bookable?: boolean;
  shopId: string;
  shopName: string;
  hasOptions?: boolean;
}

export interface ChosenVariant {
  id: string;
  label: string;
  price: number;
  stock: number;
}

/**
 * Add to cart the same way everywhere, with a "View cart" toast. Visitors
 * add without an account and sign in when they place the order (Davy, 15
 * Dec). A product with options opens the quick view to choose them. Shop
 * owners and admins don't buy, so `canBuy` is false for them.
 */
export function useAddToCart() {
  const router = useRouter();
  const role = useAuthStore((s) => (s.isAuthenticated ? s.user?.role : undefined));
  const addItem = useCartStore((s) => s.addItem);
  const openQuickView = useQuickView((s) => s.open);
  const signedIn = role === "customer";
  const canBuy = !role || role === "customer";

  const add = (p: AddableProduct, { quantity = 1, variant }: { quantity?: number; variant?: ChosenVariant } = {}) => {
    const line: Omit<CartItem, "quantity"> = {
      productId: p.id,
      name: p.name,
      image: p.photo ?? undefined,
      price: variant?.price ?? p.price,
      originalPrice: variant ? undefined : (p.wasPrice ?? undefined),
      stock: p.isService ? Math.max(quantity, 1) : (variant?.stock ?? p.stock),
      ...(p.isService ? { uncounted: true } : {}),
      shopId: p.shopId,
      shopName: p.shopName,
      ...(variant ? { variantId: variant.id, variantLabel: variant.label } : {}),
    };
    addItem(line, quantity);
    // Visitors fill a cart too; the cart asks them to sign in when they order.
    showToast(p.bookable ? "In your cart. Pick your day at checkout" : "Added to cart", { action: { label: "View cart", onClick: () => router.push("/cart") } });
  };

  /** Cards and posts: choose options first when the product has them. */
  const addOrChoose = (p: AddableProduct) => {
    if (p.hasOptions) openQuickView(p.slug || p.id);
    else add(p);
  };

  return { add, addOrChoose, canBuy, signedIn };
}

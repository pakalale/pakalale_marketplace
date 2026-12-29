"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icons } from "@/components/icons";
import { Avatar, Button, IconButton, type IconButtonVariant } from "@/components/pk";
import { useAuthStore } from "@/store/authStore";
import { useHydrated } from "@/hooks/useHydrated";
import { cartItemCount, useCartStore } from "@/store/cartStore";
import { useNotificationStore } from "@/store/notificationStore";

const SEARCH_WORDS = [
  "phones",
  "shoes",
  "groceries",
  "laptops",
  "jewelry",
  "furniture",
  "books",
  "cosmetics",
];

/** The search field in a top bar, as a link to the search page where typing happens. */
export function SearchLink({ placeholder, value }: { placeholder: string; value?: string }) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (value) return;
    const interval = setInterval(() => setTick((t) => t + 1), 80);
    return () => clearInterval(interval);
  }, [value]);

  // Derive the currently displayed word and its character count from tick.
  let remaining = tick;
  let wordIdx = 0;
  while (true) {
    const word = SEARCH_WORDS[wordIdx % SEARCH_WORDS.length];
    const cycle = 2 * word.length + 16;
    if (remaining < cycle) break;
    remaining -= cycle;
    wordIdx++;
  }
  const word = SEARCH_WORDS[wordIdx % SEARCH_WORDS.length];
  let charCount: number;
  if (remaining < word.length) {
    charCount = remaining + 1;
  } else if (remaining < word.length + 12) {
    charCount = word.length;
  } else if (remaining < 2 * word.length + 12) {
    charCount = 2 * word.length + 12 - remaining;
  } else {
    charCount = 0;
  }
  const displayed = charCount > 0 ? word.slice(0, charCount) : "";

  const text = value ? value : displayed ? displayed : placeholder;

  return (
    <Link href={value ? `/search?q=${encodeURIComponent(value)}` : "/search"} className="pk-search min-w-0 text-ink-muted" aria-label="Search">
      <Icons.search className="pk-ico flex-none" aria-hidden />
      <span className={value ? "truncate text-body text-ink lg:text-body-sm" : "truncate text-body lg:text-body-sm"}>
        {text}
        {!value && displayed && <span className="pk-caret" aria-hidden />}
      </span>
    </Link>
  );
}

/** The cart icon with its count; one cart page for visitors and customers. */
export function CartButton({ variant }: { variant?: IconButtonVariant }) {
  const mounted = useHydrated();
  const cart = useCartStore((s) => cartItemCount(s.items));
  const count = mounted ? cart : 0;
  return (
    <IconButton
      icon={Icons.cart}
      label={count ? `Cart, ${count} items` : "Cart"}
      count={count}
      href="/cart"
      variant={variant}
    />
  );
}

/** Right side of the desktop top bar: notifications and cart, or sign in and create account. */
export function DesktopActions({ signedIn, showCart = signedIn }: { signedIn: boolean; showCart?: boolean }) {
  const mounted = useHydrated();
  const unread = useNotificationStore((s) => s.unreadCount);
  const user = useAuthStore((s) => s.user);
  if (signedIn) {
    const name = user ? `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.email : "";
    return (
      <>
        <IconButton icon={Icons.notifications} label="Notifications" count={mounted ? unread : 0} href="/customer/notifications" variant="filled" />
        {showCart && <CartButton variant="filled" />}
        {mounted && user && (
          <Link href={user.role === "shop_owner" ? "/shop/settings" : user.role === "admin" ? "/admin" : "/customer/settings"} className="ml-1 flex items-center gap-2 rounded-full py-1 pl-1 pr-3 hover:bg-fill-hover">
            <Avatar name={name} src={user.avatar} size="md" />
            <span className="max-w-[140px] truncate text-body-sm font-bold text-ink">{name}</span>
          </Link>
        )}
      </>
    );
  }
  return (
    <>
      {showCart && <CartButton variant="filled" />}
      <Link href="/login" className="flex h-10 items-center px-3 text-body-sm font-semibold text-ink-brand">
        Sign in
      </Link>
      <Button href="/signup" variant="brand">
        Create account
      </Button>
    </>
  );
}

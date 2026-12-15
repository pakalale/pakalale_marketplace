"use client";

import Link from "next/link";
import { Icons } from "@/components/icons";
import { Button, IconButton } from "@/components/pk";
import { useHydrated } from "@/hooks/useHydrated";
import { cartItemCount, useCartStore } from "@/store/cartStore";
import { useNotificationStore } from "@/store/notificationStore";

/** The search field in a top bar, as a link to the search page where typing happens. */
export function SearchLink({ placeholder, value }: { placeholder: string; value?: string }) {
  return (
    <Link href={value ? `/search?q=${encodeURIComponent(value)}` : "/search"} className="pk-search min-w-0 text-ink-muted" aria-label="Search">
      <Icons.search className="pk-ico flex-none" aria-hidden />
      <span className={value ? "truncate text-body text-ink lg:text-body-sm" : "truncate text-body lg:text-body-sm"}>{value || placeholder}</span>
    </Link>
  );
}

export function CartButton({ signedIn }: { signedIn: boolean }) {
  const mounted = useHydrated();
  const cart = useCartStore((s) => cartItemCount(s.items));
  const count = mounted ? cart : 0;
  return (
    <IconButton
      icon={Icons.cart}
      label={count ? `Cart, ${count} items` : "Cart"}
      count={count}
      href={signedIn ? "/customer/cart" : "/cart"}
    />
  );
}

/** Right side of the desktop top bar: notifications and cart, or sign in and create account. */
export function DesktopActions({ signedIn, showCart = signedIn }: { signedIn: boolean; showCart?: boolean }) {
  const mounted = useHydrated();
  const unread = useNotificationStore((s) => s.unreadCount);
  if (signedIn) {
    return (
      <>
        <IconButton icon={Icons.notifications} label="Notifications" dot={mounted && unread > 0} href="/customer/notifications" />
        {showCart && <CartButton signedIn />}
      </>
    );
  }
  return (
    <>
      {showCart && <CartButton signedIn={false} />}
      <Link href="/login" className="flex h-10 items-center px-3 text-body-sm font-semibold text-ink-brand">
        Sign in
      </Link>
      <Button href="/signup" variant="brand">
        Create account
      </Button>
    </>
  );
}

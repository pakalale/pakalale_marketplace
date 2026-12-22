"use client";

import Link from "next/link";
import { Icons } from "@/components/icons";
import { Avatar, Button, IconButton, type IconButtonVariant } from "@/components/pk";
import { useAuthStore } from "@/store/authStore";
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

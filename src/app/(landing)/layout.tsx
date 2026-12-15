"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AppFrame } from "@/components/app/AppFrame";
import { Icons } from "@/components/icons";
import Footer from "@/components/landing/Footer";
import { Button, IconButton, Skeleton, TopBar, TopBarDesktop } from "@/components/pk";
import { useHydrated } from "@/hooks/useHydrated";
import { useAuthStore } from "@/store/authStore";
import { cartItemCount, useCartStore } from "@/store/cartStore";

/** Signed-in visitors use the same pages inside their own account area. */
function accountPageFor(role: string | undefined, pathname: string) {
  if (role === "admin") return "/admin";
  if (role === "shop_owner") return "/shop/feed";
  if (pathname === "/cart") return "/customer/cart";
  if (pathname === "/saved") return "/customer/saved";
  if (pathname === "/search") return "/customer/search";
  return "/customer";
}

/**
 * Top bars for the public pages the redesign hasn't reached yet (cart, saved,
 * search). Home brings its own.
 */
function GuestBars() {
  const mounted = useHydrated();
  const cart = useCartStore((s) => cartItemCount(s.items));
  const count = mounted ? cart : 0;
  const search = (placeholder: string) => (
    <Link href="/search" className="pk-search min-w-0 text-ink-muted" aria-label="Search">
      <Icons.search className="pk-ico flex-none" aria-hidden />
      <span className="truncate text-body lg:text-body-sm">{placeholder}</span>
    </Link>
  );
  return (
    <>
      <TopBar
        search={search("Search Pakalale")}
        actions={<IconButton icon={Icons.cart} label={count ? `Cart, ${count} items` : "Cart"} count={count} href="/cart" />}
      />
      <TopBarDesktop
        search={search("Search products, shops and markets")}
        actions={
          <>
            <IconButton icon={Icons.cart} label={count ? `Cart, ${count} items` : "Cart"} count={count} href="/cart" />
            <Link href="/login" className="flex h-10 items-center px-3 text-body-sm font-semibold text-ink-brand">
              Sign in
            </Link>
            <Button href="/signup" variant="brand">
              Create account
            </Button>
          </>
        }
      />
    </>
  );
}

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { isAuthenticated, user, login } = useAuthStore();
  // Persisted stores only exist in the browser, so the frame waits for hydration.
  const mounted = useHydrated();
  const [sessionChecked, setSessionChecked] = useState(false);
  const destination = accountPageFor(user?.role, pathname);

  useEffect(() => {
    if (!mounted) return;
    let active = true;
    fetch("/api/auth/me")
      .then(async (response) => {
        if (!response.ok) return;
        const data = await response.json();
        if (active && data.user) login(data.user);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setSessionChecked(true);
      });
    return () => {
      active = false;
    };
  }, [login, mounted]);

  useEffect(() => {
    if (!mounted || !sessionChecked || !isAuthenticated || !user || pathname === destination) return;
    router.replace(destination);
  }, [destination, isAuthenticated, mounted, pathname, router, sessionChecked, user]);

  if (!mounted || !sessionChecked || (isAuthenticated && user)) {
    // The frame's outline while the session is checked, instead of a spinner.
    return (
      <div className="min-h-dvh bg-bg" aria-busy="true" aria-label="Loading">
        <div className="h-[var(--topbar-h)] border-b border-line bg-surface lg:h-[var(--topbar-h-desktop)]" />
        <div className="mx-auto flex max-w-[var(--feed-w)] flex-col gap-3 p-4">
          <Skeleton className="h-24 rounded-[var(--radius-lg)]" />
          <Skeleton className="h-72 rounded-[var(--radius-lg)]" />
        </div>
      </div>
    );
  }

  const isHome = pathname === "/";
  return (
    <AppFrame role="guest">
      {!isHome && <GuestBars />}
      {children}
      {!isHome && <Footer />}
    </AppFrame>
  );
}

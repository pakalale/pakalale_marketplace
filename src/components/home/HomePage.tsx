"use client";

import Link from "next/link";
import { useState } from "react";
import { Icons } from "@/components/icons";
import { Button, IconButton, ShellColumns, TopBar, TopBarDesktop } from "@/components/pk";
import { useHydrated } from "@/hooks/useHydrated";
import { useAuthStore } from "@/store/authStore";
import { cartItemCount, useCartStore } from "@/store/cartStore";
import { useNotificationStore } from "@/store/notificationStore";
import { HomeFeed } from "./HomeFeed";
import { HomeRail } from "./HomeRail";
import { LookingForComposer } from "./LookingForComposer";
import { WelcomeBanner } from "./WelcomeBanner";

/** The search field in the top bars: opens the search page, where typing happens. */
function SearchLink({ href, placeholder }: { href: string; placeholder: string }) {
  return (
    <Link href={href} className="pk-search min-w-0 text-ink-muted" aria-label="Search">
      <Icons.search className="pk-ico flex-none" aria-hidden />
      <span className="truncate text-body lg:text-body-sm">{placeholder}</span>
    </Link>
  );
}

/**
 * Home, for logged-out visitors (`/`) and customers (`/customer`): the same
 * feed in the same frame, with the welcome and "Sell on Pakalale" for guests,
 * and the Looking-for composer and shops to follow for customers.
 */
export function HomePage({ role }: { role: "guest" | "customer" }) {
  const signedIn = role === "customer";
  const mounted = useHydrated();
  const user = useAuthStore((s) => s.user);
  const cart = useCartStore((s) => cartItemCount(s.items));
  const unread = useNotificationStore((s) => s.unreadCount);
  const [refreshKey, setRefreshKey] = useState(0);

  const searchHref = signedIn ? "/customer/search" : "/search";
  const marketsHref = signedIn ? "/customer/locations" : null;
  const cartCount = mounted ? cart : 0;
  const name = user ? `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || "there" : "there";

  const phoneActions = signedIn ? (
    <IconButton icon={Icons.cart} label={cartCount ? `Cart, ${cartCount} items` : "Cart"} count={cartCount} href="/customer/cart" />
  ) : (
    <Link href="/login" className="flex h-11 items-center px-3 text-body-sm font-semibold text-ink-brand">
      Sign in
    </Link>
  );

  const desktopActions = signedIn ? (
    <>
      <IconButton icon={Icons.notifications} label="Notifications" dot={mounted && unread > 0} href="/customer/notifications" />
      <IconButton icon={Icons.cart} label={cartCount ? `Cart, ${cartCount} items` : "Cart"} count={cartCount} href="/customer/cart" />
    </>
  ) : (
    <>
      <Link href="/login" className="flex h-10 items-center px-3 text-body-sm font-semibold text-ink-brand">
        Sign in
      </Link>
      <Button href="/signup" variant="brand">
        Create account
      </Button>
    </>
  );

  return (
    <>
      <TopBar search={<SearchLink href={searchHref} placeholder="Search Pakalale" />} actions={phoneActions} />
      <TopBarDesktop search={<SearchLink href={searchHref} placeholder="Search products, shops and markets" />} actions={desktopActions} />
      <ShellColumns
        className="pt-3 lg:pt-6"
        rail={
          <HomeRail
            signedIn={signedIn}
            marketsHref={marketsHref}
            marketHref={(slug) => (signedIn ? `/customer/locations/${slug}` : null)}
            shopHref={(shop) => (signedIn ? `/customer/profile/${shop.ownerId}` : null)}
          />
        }
      >
        <div className="flex flex-col gap-3 lg:gap-4">
          {!signedIn && <WelcomeBanner />}
          {signedIn && (
            <div className="hidden lg:block">
              <LookingForComposer name={name} avatar={user?.avatar} onPosted={() => setRefreshKey((k) => k + 1)} />
            </div>
          )}
          <HomeFeed
            signedIn={signedIn}
            profileBase={signedIn ? "/customer/profile" : null}
            marketsHref={marketsHref}
            refreshKey={refreshKey}
          />
        </div>
      </ShellColumns>
    </>
  );
}

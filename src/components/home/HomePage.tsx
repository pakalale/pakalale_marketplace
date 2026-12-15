"use client";

import Link from "next/link";
import { useState } from "react";
import { CartButton, DesktopActions, SearchLink } from "@/components/app/TopActions";
import { ShellColumns, TopBar, TopBarDesktop } from "@/components/pk";
import { useAuthStore } from "@/store/authStore";
import { AdminBanner } from "@/components/discover/shared";
import { HomeFeed } from "./HomeFeed";
import { HomeRail } from "./HomeRail";
import { LookingForComposer } from "./LookingForComposer";
import { WelcomeBanner } from "./WelcomeBanner";

/**
 * Home, for logged-out visitors (`/`) and customers (`/customer`): the same
 * feed in the same frame, with the welcome and "Sell on Pakalale" for guests,
 * and the Looking-for composer and shops to follow for customers.
 */
export function HomePage({ role }: { role: "guest" | "customer" }) {
  const signedIn = role === "customer";
  const user = useAuthStore((s) => s.user);
  const [refreshKey, setRefreshKey] = useState(0);

  const marketsHref = signedIn ? "/customer/locations" : null;
  const name = user ? `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || "there" : "there";

  const phoneActions = signedIn ? (
    <CartButton signedIn />
  ) : (
    <Link href="/login" className="flex h-11 items-center px-3 text-body-sm font-semibold text-ink-brand">
      Sign in
    </Link>
  );

  return (
    <>
      <TopBar search={<SearchLink placeholder="Search Pakalale" />} actions={phoneActions} />
      <TopBarDesktop search={<SearchLink placeholder="Search products, shops and markets" />} actions={<DesktopActions signedIn={signedIn} />} />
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
          {/* Correction 3: the admin's live banner sits at the top of the feed. */}
          <AdminBanner className="mx-4 lg:mx-0" />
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

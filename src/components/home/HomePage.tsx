"use client";

import { useEffect, useState } from "react";
import { CartButton, DesktopActions, SearchLink } from "@/components/app/TopActions";
import { Icons } from "@/components/icons";
import { Button, IconButton, RailSection, ShellColumns, TopBar, TopBarDesktop } from "@/components/pk";
import { useHydrated } from "@/hooks/useHydrated";
import { useAuthStore } from "@/store/authStore";
import { useNotificationStore } from "@/store/notificationStore";
import { AdminBanner } from "@/components/discover/shared";
import { HomeFeed } from "./HomeFeed";
import { HomeRail } from "./HomeRail";
import { LookingForComposer } from "./LookingForComposer";
import {
  CategoryRow,
  DealsList,
  DealsStrip,
  FeedEnd,
  FollowingRow,
  Greeting,
  MarketList,
  MarketStrip,
  OrderCard,
  SaveForLater,
  WelcomeCard,
  useCustomerHome,
} from "./HomeSections";

/**
 * On phones the top bar slides away while reading down the feed and comes back
 * on the way up; the feed tabs follow it (CSS reads data-bar-hidden).
 */
function useBarHidesOnScroll() {
  useEffect(() => {
    const root = document.documentElement;
    let last = window.scrollY;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const y = window.scrollY;
        // A few pixels of give, so a shaky thumb doesn't flicker the bar.
        if (Math.abs(y - last) < 8) return;
        if (y > last && y > 120) root.dataset.barHidden = "";
        else delete root.dataset.barHidden;
        last = y;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
      delete root.dataset.barHidden;
    };
  }, []);
}

/**
 * Home, for logged-out visitors (`/`) and customers (`/customer`): the shared
 * feed with ways into the markets around it. Guests get the welcome and a
 * nudge to sign in; customers their order, the shops they follow and the
 * Looking-for composer.
 */
export function HomePage({ role }: { role: "guest" | "customer" }) {
  const signedIn = role === "customer";
  const user = useAuthStore((s) => s.user);
  const mounted = useHydrated();
  const unread = useNotificationStore((s) => s.unreadCount);
  const home = useCustomerHome(signedIn);
  const [refreshKey, setRefreshKey] = useState(0);
  useBarHidesOnScroll();

  const name = user ? `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() : "";
  const order = home?.order ?? null;

  const phoneActions = (
    <div className="flex items-center gap-2">
      <IconButton icon={Icons.search} label="Search" href="/search" variant="filled" />
      {signedIn && <IconButton icon={Icons.notifications} label="Notifications" href="/customer/notifications" dot={mounted && unread > 0} variant="filled" />}
      <CartButton variant="filled" />
    </div>
  );

  const rail = (
    <>
      {order && <OrderCard order={order} className="pk-rail-section" />}
      <MarketList />
      <DealsList />
      {signedIn ? (
        <HomeRail signedIn marketsHref="/markets" marketHref={(slug) => `/markets/${slug}`} shopHref={(shop) => `/s/${shop.id}`} markets={false} />
      ) : (
        <RailSection title="Sell on Pakalale">
          <div className="flex gap-3">
            <span className="pk-tile flex-none">
              <Icons.shop aria-hidden />
            </span>
            <div className="flex flex-col items-start gap-3">
              <p className="m-0 text-body-sm text-ink-muted">Post your stock, take orders and get paid at your stall. Free to start.</p>
              <Button href="/sell" variant="secondary" size="sm">
                Open a shop
              </Button>
            </div>
          </div>
        </RailSection>
      )}
    </>
  );

  return (
    <>
      <TopBar actions={phoneActions} className="pk-topbar-hides" />
      <TopBarDesktop search={<SearchLink placeholder="Search products, shops and markets" />} actions={<DesktopActions signedIn={signedIn} />} />
      <ShellColumns className="lg:pt-6" rail={rail}>
        <div className="flex flex-col gap-1.5 pt-1.5 lg:gap-5 lg:pt-0">
          {signedIn ? (
            <>
              <Greeting name={user?.firstName ?? ""} className="px-4 pt-2.5 lg:px-1 lg:pt-0" />
              {order && <OrderCard order={order} className="mx-1.5 lg:hidden" />}
              {home && <FollowingRow shops={home.following} />}
            </>
          ) : (
            <WelcomeCard />
          )}
          {/* Phones reach categories and markets here; desktop has the sidebar and rail. */}
          <div className="flex flex-col gap-4 py-2 lg:hidden">
            <CategoryRow />
            <MarketStrip />
          </div>
          {/* Correction 3: the admin's live banner sits at the top of the feed. */}
          <AdminBanner className="mx-1.5 lg:mx-0" />
          {signedIn && (
            <div className="hidden lg:block">
              <LookingForComposer name={name || "there"} avatar={user?.avatar} onPosted={() => setRefreshKey((k) => k + 1)} />
            </div>
          )}
          <HomeFeed
            signedIn={signedIn}
            profileBase={signedIn ? "/customer/profile" : null}
            marketsHref="/markets"
            refreshKey={refreshKey}
            afterSecond={<div className="lg:hidden">{signedIn ? <DealsStrip /> : <SaveForLater />}</div>}
            end={
              signedIn ? (
                <FeedEnd text="Follow more shops to see more of what they post." action={<Button href="/markets" variant="primary">Browse markets</Button>} />
              ) : (
                <FeedEnd text="Create an account to follow shops and get their new stock first." action={<Button href="/signup" variant="primary">Create account</Button>} />
              )
            }
          />
        </div>
      </ShellColumns>
    </>
  );
}

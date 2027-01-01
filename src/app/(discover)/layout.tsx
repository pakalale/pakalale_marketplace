"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AppFrame } from "@/components/app/AppFrame";
import { Skeleton } from "@/components/pk";
import { useGlobalSocket } from "@/hooks/useGlobalSocket";
import { useHydrated } from "@/hooks/useHydrated";
import { homeForRole } from "@/lib/authRedirect";
import { useAuthStore } from "@/store/authStore";

/**
 * Search, categories, Deals, markets, shops, products and posts: one address
 * for everyone. Logged-out visitors see them in the public frame, customers in
 * theirs. Shop owners and admins have their own areas until those are
 * redesigned, apart from posts and products, which they read here.
 */
export default function DiscoverLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const mounted = useHydrated();
  const { user, isAuthenticated, login, logout, hasCheckedSession: checked, markSessionChecked } = useAuthStore();
  useGlobalSocket(isAuthenticated && user?.role === "customer" ? user.id : undefined);

  useEffect(() => {
    if (!mounted) return;
    let active = true;
    fetch("/api/auth/me")
      .then(async (response) => {
        if (!active) return;
        if (!response.ok) return;
        const data = await response.json();
        if (data.user) login(data.user);
        // A stored user whose session has ended browses as a guest.
        else if (useAuthStore.getState().isAuthenticated) await logout();
      })
      .catch(() => {})
      .finally(() => {
        if (active) markSessionChecked();
      });
    return () => {
      active = false;
    };
  }, [login, logout, markSessionChecked, mounted]);

  const pathname = usePathname();
  const role = user?.role;
  const otherRole = checked && isAuthenticated && role !== undefined && role !== "customer";
  // Posts, products and storefronts are for everyone: shop owners open posts
  // from their notifications, share product links and check "View my shop".
  // They read them in their own frame (Phase 5a); admins in a bare page.
  const openToAll = /^\/(p|post|s)\//.test(pathname ?? "") || ["/sell", "/how-it-works", "/help", "/contact"].includes(pathname ?? "") || /^\/(help|legal)\//.test(pathname ?? "");
  const elsewhere = otherRole && !openToAll;
  useEffect(() => {
    if (elsewhere && role) router.replace(homeForRole(role));
  }, [elsewhere, role, router]);

  // The check can take a second or more on slow data, so visitors and customers
  // see the page (their cart is in this browser) while it runs. Shop owners and
  // admins wait for it: it decides whether they stay.
  const waiting = !checked && isAuthenticated && role !== undefined && role !== "customer";
  if (!mounted || waiting || elsewhere) {
    return (
      <div className="min-h-dvh bg-bg" aria-busy="true" aria-label="Loading">
        <div className="h-[var(--topbar-h)] border-b border-line bg-surface lg:h-[var(--topbar-h-desktop)]" />
        <div className="grid grid-cols-2 gap-3 p-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="aspect-[3/4] rounded-[var(--radius-lg)]" />
          ))}
        </div>
      </div>
    );
  }

  if (otherRole && role === "shop_owner") return <AppFrame role="shop_owner">{children}</AppFrame>;
  if (otherRole) return <div className="min-h-dvh bg-bg">{children}</div>;
  return <AppFrame role={isAuthenticated && role === "customer" ? "customer" : "guest"}>{children}</AppFrame>;
}

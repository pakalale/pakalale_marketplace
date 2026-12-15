"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppFrame } from "@/components/app/AppFrame";
import { Skeleton } from "@/components/pk";
import { useGlobalSocket } from "@/hooks/useGlobalSocket";
import { useHydrated } from "@/hooks/useHydrated";
import { homeForRole } from "@/lib/authRedirect";
import { useAuthStore } from "@/store/authStore";

/**
 * Search, categories and Deals: one address for everyone. Logged-out visitors
 * see them in the public frame, customers in theirs. Shop owners and admins
 * have their own areas until those are redesigned.
 */
export default function DiscoverLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const mounted = useHydrated();
  const { user, isAuthenticated, login, logout } = useAuthStore();
  const [checked, setChecked] = useState(false);
  useGlobalSocket(isAuthenticated && user?.role === "customer" ? user.id : undefined);

  useEffect(() => {
    if (!mounted) return;
    let active = true;
    fetch("/api/auth/me")
      .then(async (response) => {
        if (!active) return;
        if (!response.ok) {
          // A stored user whose session has ended browses as a guest.
          if (response.status === 401 && useAuthStore.getState().isAuthenticated) await logout();
          return;
        }
        const data = await response.json();
        if (data.user) login(data.user);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setChecked(true);
      });
    return () => {
      active = false;
    };
  }, [login, logout, mounted]);

  const role = user?.role;
  const elsewhere = checked && isAuthenticated && role !== undefined && role !== "customer";
  useEffect(() => {
    if (elsewhere && role) router.replace(homeForRole(role));
  }, [elsewhere, role, router]);

  if (!mounted || !checked || elsewhere) {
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

  return <AppFrame role={isAuthenticated && role === "customer" ? "customer" : "guest"}>{children}</AppFrame>;
}

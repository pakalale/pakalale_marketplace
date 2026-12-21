"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuthStore } from "@/store/authStore";

/** Shop pages are for shop owners (and admins). The frame comes from the dashboard layout. */
export default function ShopLayout({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user, hasCheckedSession } = useAuthStore();
  const router = useRouter();
  const wrongRole = Boolean(user && user.role !== "shop_owner" && user.role !== "admin");

  useEffect(() => {
    if (hasCheckedSession && !isAuthenticated) router.replace("/login");
    else if (wrongRole) router.replace(user?.role === "customer" ? "/customer" : "/login");
  }, [hasCheckedSession, isAuthenticated, wrongRole, user?.role, router]);

  if (!hasCheckedSession || wrongRole) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-brand" aria-label="Loading" />
      </div>
    );
  }
  if (!isAuthenticated || !user) return null;
  return <>{children}</>;
}

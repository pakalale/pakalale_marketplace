"use client";

import { BookOpen, Camera, Car, Dumbbell, House, LayoutGrid, Package, Shapes, ShoppingBag, Smartphone, Sparkles, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { CartButton, DesktopActions, SearchLink } from "@/components/app/TopActions";
import { Icons } from "@/components/icons";
import { Banner, IconButton, TopBar, TopBarDesktop } from "@/components/pk";
import { formatEndsAt } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";

/** One icon per category, matching the design's tiles where it shows one. */
const CATEGORY_ICONS: Record<string, LucideIcon> = {
  phones: Smartphone,
  electronics: LayoutGrid,
  fashion: ShoppingBag,
  "home-and-kitchen": House,
  services: Camera,
  "food-and-groceries": Package,
  "beauty-and-health": Sparkles,
  "sports-and-outdoor": Dumbbell,
  "books-and-stationery": BookOpen,
  "car-parts": Car,
};
export const categoryIcon = (slug: string): LucideIcon => CATEGORY_ICONS[slug] ?? Shapes;

export function useSignedInCustomer() {
  return useAuthStore((s) => s.isAuthenticated && s.user?.role === "customer");
}

/**
 * Top bars for an inner discovery page: back and title on phones (with the
 * search and cart buttons), the search field and account actions on desktop.
 */
export function InnerBars({ title, backHref, searchValue, phoneSearch = true }: { title: string; backHref: string; searchValue?: string; phoneSearch?: boolean }) {
  const signedIn = useSignedInCustomer();
  return (
    <>
      <TopBar
        title={title}
        backHref={backHref}
        actions={
          <>
            {phoneSearch && <IconButton icon={Icons.search} label="Search" href="/search" />}
            <CartButton signedIn={signedIn} />
          </>
        }
      />
      <TopBarDesktop search={<SearchLink placeholder="Search products, shops and markets" value={searchValue} />} actions={<DesktopActions signedIn={signedIn} showCart />} />
    </>
  );
}

interface LiveBanner {
  id: string;
  title: string;
  subtitle: string;
  endsAt: string;
}

/**
 * The admin's live banner (correction 3): top of Deals, above the chips, and
 * top of the home feed. Nothing shows when no banner is live.
 */
export function AdminBanner({ category, className }: { category?: string; className?: string }) {
  const [banner, setBanner] = useState<LiveBanner | null>(null);
  useEffect(() => {
    let active = true;
    fetch(`/api/discover/banner${category ? `?category=${encodeURIComponent(category)}` : ""}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => active && setBanner(data?.banner ?? null))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [category]);
  if (!banner) return null;
  return (
    <Banner tone="brand" icon={Icons.featured} title={banner.title} className={className}>
      {[banner.subtitle, formatEndsAt(banner.endsAt)].filter(Boolean).join(" · ")}
    </Banner>
  );
}

export function PageHead({ crumbs, title, summary, action }: { crumbs?: ReactNode; title: string; summary: string | null; action?: ReactNode }) {
  return (
    <div className="hidden flex-col gap-1 lg:flex">
      {crumbs}
      <div className="flex items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="m-0 truncate text-title font-bold text-ink">{title}</h1>
          <p className="m-0 min-h-4 text-caption text-ink-muted">{summary ?? ""}</p>
        </div>
        {action}
      </div>
    </div>
  );
}

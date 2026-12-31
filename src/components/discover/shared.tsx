"use client";

import { BookOpen, Car, Dumbbell, Shapes, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ElementType, type ReactNode } from "react";
import { useKept } from "@/lib/pageMemory";
import { CartButton, DesktopActions, SearchLink } from "@/components/app/TopActions";
import { Icons } from "@/components/icons";
import { Banner, Button, TopBar, TopBarDesktop, showToast } from "@/components/pk";
import { createChat } from "@/hooks/useApi";
import { homeForRole } from "@/lib/authRedirect";
import { formatEndsAt } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";
import { useSignInPrompt } from "@/store/signInPromptStore";

/** One icon per category: the design's filled ones where it has one, Lucide for the rest. */
const CATEGORY_ICONS: Record<string, ElementType> = {
  phones: Smartphone,
  electronics: Icons.electronics,
  fashion: Icons.fashion,
  "home-and-kitchen": Icons.home,
  services: Icons.takePhoto,
  "food-and-groceries": Icons.food,
  "beauty-and-health": Icons.beauty,
  "sports-and-outdoor": Dumbbell,
  "books-and-stationery": BookOpen,
  "car-parts": Car,
};
export const categoryIcon = (slug: string): ElementType => CATEGORY_ICONS[slug] ?? Shapes;

export function useSignedInCustomer() {
  return useAuthStore((s) => s.isAuthenticated && s.user?.role === "customer");
}

/**
 * Top bars for an inner discovery page: back and title on phones (with the
 * search and cart buttons), the search field and account actions on desktop.
 */
export function InnerBars({
  title,
  backHref,
  searchValue,
  phoneSearch = true,
  phoneActions,
}: {
  title: string;
  backHref: string;
  searchValue?: string;
  phoneSearch?: boolean;
  /** Replaces the phone bar's search and cart buttons (Markets shows its map button there). */
  phoneActions?: ReactNode;
}) {
  return (
    <>
      <TopBar
        title={title}
        backHref={backHref}
        actions={
          phoneActions ?? (
            <>
              {phoneSearch && (
                <SearchLink placeholder="Search products, shops and markets" />
              )}
              <CartButton />
            </>
          )
        }
      />
      <DesktopBar searchValue={searchValue} />
    </>
  );
}

/** The desktop top bar alone, for pages whose phone header is their own (market photo, storefront). */
export function DesktopBar({ searchValue }: { searchValue?: string }) {
  const signedIn = useSignedInCustomer();
  const otherRole = useOtherRole();
  return (
    <TopBarDesktop
      search={<SearchLink placeholder="Search products, shops and markets" value={searchValue} />}
      actions={
        otherRole ? (
          <Button href={homeForRole(otherRole)} variant="secondary">
            Your dashboard
          </Button>
        ) : (
          <DesktopActions signedIn={signedIn} showCart />
        )
      }
    />
  );
}

/**
 * A signed-in shop owner or admin looking at a public post or product page:
 * they can read it but don't buy, so pages hide Add, Message and the cart.
 */
export function useOtherRole() {
  return useAuthStore((s) => (s.isAuthenticated && s.user && s.user.role !== "customer" ? s.user.role : null));
}

/** The phone's share sheet where there is one, else copy the link. */
export async function shareLink(title: string, path: string) {
  const url = `${window.location.origin}${path}`;
  try {
    if (navigator.share) {
      await navigator.share({ title, url });
      return;
    }
    await navigator.clipboard.writeText(url);
    showToast("Link copied");
  } catch {
    // Closing the share sheet throws too; nothing to tell the person.
  }
}

/** Google Maps directions to a pin; opens the Maps app on phones. */
export function directionsUrl(lat: number, lng: number) {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

/**
 * Follow and unfollow shops from any list. Guests are asked to sign in first
 * and the follow happens once they're in. The answer shows at once and is
 * put back if the server says no.
 */
export function useFollowShops() {
  const signedIn = useAuthStore((s) => s.isAuthenticated && (s.user?.role === "customer" || s.user?.role === "shop_owner"));
  const askToSignIn = useSignInPrompt((s) => s.open);
  // Remembered across pages, so a list opened again agrees with what was just tapped.
  const [overrides, setOverrides] = useKept<Record<string, boolean>>("follows", {});
  const isFollowing = useCallback((shop: { id: string; following?: boolean }) => overrides[shop.id] ?? Boolean(shop.following), [overrides]);
  const toggle = async (shop: { id: string; name: string; following?: boolean }) => {
    if (!signedIn) {
      askToSignIn({
        title: "Sign in to follow shops",
        description: `${shop.name}'s posts will come first in your feed.`,
        onSignedIn: () => fetch(`/api/shops/${shop.id}/follow`, { method: "POST" }).then(() => undefined),
      });
      return;
    }
    const now = !isFollowing(shop);
    setOverrides((f) => ({ ...f, [shop.id]: now }));
    const res = await fetch(`/api/shops/${shop.id}/follow`, { method: now ? "POST" : "DELETE" }).catch(() => null);
    if (!res?.ok) {
      setOverrides((f) => ({ ...f, [shop.id]: !now }));
      showToast("Couldn't update. Try again.");
    }
  };
  return { isFollowing, toggle };
}

/**
 * Message a shop: carries on the conversation already open with its owner, or
 * starts one, pinned to the order or product it was opened from. Guests are
 * asked to sign in first and come back to `returnTo`.
 */
export function useMessageShop() {
  const router = useRouter();
  const signedIn = useSignedInCustomer();
  const userId = useAuthStore((s) => s.user?.id);
  const askToSignIn = useSignInPrompt((s) => s.open);
  const [messaging, setMessaging] = useState(false);
  const message = async (shop: { name: string; ownerId: string }, returnTo: string, about?: { orderId?: string; productId?: string }) => {
    if (!signedIn || !userId) {
      askToSignIn({ title: "Sign in to message shops", description: `Ask ${shop.name} about a product before you order.`, onSignedIn: () => returnTo });
      return;
    }
    setMessaging(true);
    try {
      // The server returns the existing chat with this shop, or starts one.
      const chatId = (await createChat({ type: "general", participants: [userId, shop.ownerId], ...about }))?.chat?.id;
      router.push(chatId ? `/customer/chat/${chatId}` : "/customer/chat");
    } catch {
      setMessaging(false);
      showToast("Couldn't open the chat. Try again.");
    }
  };
  return { messaging, message };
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
  const [banner, setBanner] = useKept<LiveBanner | null>(`banner:${category ?? ""}`, null);
  useEffect(() => {
    let active = true;
    fetch(`/api/discover/banner${category ? `?category=${encodeURIComponent(category)}` : ""}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => active && setBanner(data?.banner ?? null))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [category, setBanner]);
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

"use client";

import { useSavedSync } from "@/store/wishlistStore";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Icons } from "@/components/icons";
import { AppShell, BottomNav, Button, Sidebar, navItems, type SidebarGroup } from "@/components/pk";
import { SignInSheet } from "@/components/auth/SignInSheet";
import { QuickView } from "@/components/product/QuickView";
import { useHydrated } from "@/hooks/useHydrated";
import { useCountPolling } from "@/hooks/useCountPolling";
import { useAuthStore } from "@/store/authStore";
import { cartItemCount, useCartStore } from "@/store/cartStore";
import { useChatStore } from "@/store/chatStore";
import { useNotificationStore } from "@/store/notificationStore";
import { useOrderStore } from "@/store/orderStore";

export type FrameRole = "guest" | "customer";

function customerSidebar(counts: { orders: number; messages: number; notifications: number }): SidebarGroup[] {
  return [
    {
      items: [
        { key: "home", label: "Home", href: "/customer", icon: Icons.home },
        { key: "markets", label: "Markets", href: "/markets", icon: Icons.markets },
        { key: "search", label: "Search", href: "/search", icon: Icons.search },
        { key: "deals", label: "Deals", href: "/deals", icon: Icons.deals },
        { key: "orders", label: "Orders", href: "/customer/orders", icon: Icons.ordersCustomer, count: counts.orders },
        { key: "messages", label: "Messages", href: "/customer/chat", icon: Icons.messages, count: counts.messages },
        { key: "notifications", label: "Notifications", href: "/customer/notifications", icon: Icons.notifications, count: counts.notifications },
        { key: "saved", label: "Saved", href: "/customer/saved", icon: Icons.saveProduct },
      ],
    },
    { items: [{ key: "settings", label: "Settings", href: "/customer/settings", icon: Icons.settings }] },
  ];
}

const GUEST_SIDEBAR: SidebarGroup[] = [
  {
    items: [
      { key: "home", label: "Home", href: "/", icon: Icons.home },
      { key: "markets", label: "Markets", href: "/markets", icon: Icons.markets },
      { key: "search", label: "Search", href: "/search", icon: Icons.search },
      { key: "deals", label: "Deals", href: "/deals", icon: Icons.deals },
    ],
  },
];

function GuestSidebarCard() {
  return (
    <div className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line p-4">
      <div className="flex flex-col gap-1">
        <p className="m-0 text-body-sm font-semibold text-ink">Order from local shops</p>
        <p className="m-0 text-caption text-ink-muted">Save products, message shops and track pickups.</p>
      </div>
      <Button href="/signup" variant="brand" size="sm" block>
        Create account
      </Button>
      <Link href="/login" className="text-center text-body-sm font-semibold text-ink-brand">
        Sign in
      </Link>
    </div>
  );
}

/**
 * The redesigned frame around the storefront and the customer area: sidebar
 * from 1024px, bottom nav below it, and the one sign-in sheet. Pages bring
 * their own top bars, since each page's bar is different.
 */
export function AppFrame({ role, children }: { role: FrameRole; children: ReactNode }) {
  const mounted = useHydrated();
  const user = useAuthStore((s) => s.user);
  const cart = useCartStore((s) => cartItemCount(s.items));
  const messages = useChatStore((s) => s.totalUnread);
  const orders = useOrderStore((s) => s.activeOrderCount);
  const notifications = useNotificationStore((s) => s.unreadCount);
  useCountPolling(role === "customer" ? user?.id : undefined);
  // Hearts follow the account: merge this browser's once, then show the account's.
  useSavedSync();
  // A product or a post pins its own buttons (Add to cart, Write a comment)
  // where the bottom nav would be, as the design shows; so do the cart and
  // checkout (Checkout, Place orders), one order's pages and an open chat, which go back to the list; Notifications and Saved open with a back arrow too.
  const pathname = usePathname();
  const focused =
    /^\/(p|post)\//.test(pathname ?? "") || /^\/customer\/orders\/[^/]+/.test(pathname ?? "") || /^\/customer\/chat\/[^/]+/.test(pathname ?? "") || ["/customer/notifications", "/customer/saved", "/saved"].includes(pathname ?? "") || pathname === "/cart" || (pathname ?? "").startsWith("/customer/checkout");

  // Persisted counts only exist in the browser; show none until hydrated.
  const n = (value: number) => (mounted ? value : 0);

  const bottom = navItems(role)
    .map((item) =>
      item.key === "orders" ? { ...item, count: n(orders) }
        : item.key === "messages" ? { ...item, count: n(messages) }
          : item.key === "cart" ? { ...item, count: n(cart) }
            : item
    );

  const sidebar =
    role === "customer" ? (
      <Sidebar
        homeHref="/customer"
        groups={customerSidebar({ orders: n(orders), messages: n(messages), notifications: n(notifications) })}
        user={user ? { name: `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.email, subtitle: "Customer", avatar: user.avatar, href: "/customer/settings" } : undefined}
      />
    ) : (
      <Sidebar homeHref="/" groups={GUEST_SIDEBAR} footer={<GuestSidebarCard />} />
    );

  return (
    <AppShell sidebar={sidebar} bottomNav={focused ? undefined : <BottomNav items={bottom} />}>
      {children}
      <SignInSheet />
      <QuickView />
    </AppShell>
  );
}

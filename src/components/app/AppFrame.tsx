"use client";

import { useSavedSync } from "@/store/wishlistStore";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icons } from "@/components/icons";
import { AppShell, BottomNav, Button, Sidebar, navItems, type SidebarGroup } from "@/components/pk";
import { SignInSheet } from "@/components/auth/SignInSheet";
import { QuickView } from "@/components/product/QuickView";
import { useHydrated } from "@/hooks/useHydrated";
import { appScroller } from "@/lib/appScroll";
import { useCountPolling } from "@/hooks/useCountPolling";
import { useAuthStore } from "@/store/authStore";
import { cartItemCount, useCartStore } from "@/store/cartStore";
import { useChatStore } from "@/store/chatStore";
import { useNotificationStore } from "@/store/notificationStore";
import { useOrderStore } from "@/store/orderStore";
import { useOwnShop } from "@/components/shop/useOwnShop";
import { rememberSitePage } from "@/lib/authRedirect";
import { OfflineBar } from "@/components/system/SystemStates";
import { notePage } from "@/lib/viewSource";
import { categoryIcon } from "@/components/discover/shared";
import { useCategories } from "@/components/home/HomeSections";

export type FrameRole = "guest" | "customer" | "shop_owner";

function customerSidebar(counts: { orders: number; messages: number; notifications: number }): SidebarGroup[] {
  return [
    {
      items: [
        { key: "home", label: "Home", href: "/customer", icon: Icons.home },
        { key: "markets", label: "Markets", href: "/markets", icon: Icons.markets },
        { key: "shops", label: "Shops", href: "/shops", icon: Icons.shop },
        { key: "search", label: "Search", href: "/search", icon: Icons.search },
        { key: "promotions", label: "Promotions", href: "/promotions", icon: Icons.deals },
        { key: "orders", label: "Orders", href: "/customer/orders", icon: Icons.ordersCustomer, count: counts.orders },
        { key: "messages", label: "Messages", href: "/customer/chat", icon: Icons.messages, count: counts.messages },
        { key: "notifications", label: "Notifications", href: "/customer/notifications", icon: Icons.notifications, count: counts.notifications },
        { key: "saved", label: "Saved", href: "/customer/saved", icon: Icons.saveProduct },
      ],
    },
    { items: [{ key: "settings", label: "Settings", href: "/customer/settings", icon: Icons.settings }] },
  ];
}

function shopSidebar(counts: { orders: number; messages: number; notifications: number }): SidebarGroup[] {
  return [
    {
      items: [
        { key: "home", label: "Home", href: "/shop", icon: Icons.home },
        { key: "orders", label: "Orders", href: "/shop/orders", icon: Icons.ordersShop, count: counts.orders },
        { key: "products", label: "Products", href: "/shop/products", icon: Icons.products },
        { key: "promotions", label: "Promotions", href: "/shop/promotions", icon: Icons.deals },
        { key: "messages", label: "Messages", href: "/shop/chat", icon: Icons.messages, count: counts.messages },
        { key: "notifications", label: "Notifications", href: "/shop/notifications", icon: Icons.notifications, count: counts.notifications },
        { key: "analytics", label: "Analytics", href: "/shop/analytics", icon: Icons.analytics },
        { key: "sales", label: "Sales book", href: "/shop/sales", icon: Icons.salesBook },
        { key: "smart", label: "Smart products", href: "/shop/smart-products", icon: Icons.smartProducts },
        { key: "myshop", label: "My shop", href: "/shop/my-shop", icon: Icons.shop, match: ["/shop/visitors", "/shop/setup", "/shop/verify"] },
      ],
    },
    { items: [{ key: "settings", label: "Settings", href: "/shop/settings", icon: Icons.settings }] },
  ];
}

/** Categories go after the main items and before Settings. */
function insertCategories(groups: SidebarGroup[], categories: SidebarGroup[]) {
  return [groups[0], ...categories, ...groups.slice(1)];
}

const GUEST_SIDEBAR: SidebarGroup[] = [
  {
    items: [
      { key: "home", label: "Home", href: "/", icon: Icons.home },
      { key: "markets", label: "Markets", href: "/markets", icon: Icons.markets },
      { key: "shops", label: "Shops", href: "/shops", icon: Icons.shop },
      { key: "search", label: "Search", href: "/search", icon: Icons.search },
      { key: "promotions", label: "Promotions", href: "/promotions", icon: Icons.deals },
    ],
  },
];

function GuestSidebarCard() {
  return (
    <div className="flex flex-col gap-3 rounded-[var(--radius-lg)] bg-fill-muted p-4">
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
  const shop = useOwnShop(role === "shop_owner" ? user?.id : undefined);
  const shopId = shop?.id;
  const cart = useCartStore((s) => cartItemCount(s.items));
  const messages = useChatStore((s) => s.totalUnread);
  const orders = useOrderStore((s) => s.activeOrderCount);
  const notifications = useNotificationStore((s) => s.unreadCount);
  useCountPolling(role === "guest" ? undefined : user?.id, { newOrders: false, shopId });
  // Buyers' sidebar lists the busiest categories under the main items.
  const categories = useCategories(role !== "shop_owner");
  const categoryGroup: SidebarGroup[] = categories?.length
    ? [{ heading: "Categories", compact: true, items: categories.slice(0, 6).map((c) => ({ key: `c-${c.slug}`, label: c.name, href: `/c/${c.slug}`, icon: categoryIcon(c.slug) })) }]
    : [];
  // Hearts follow the account: merge this browser's once, then show the account's.
  useSavedSync();
  const pathname = usePathname();
  const [navVisible, setNavVisible] = useState(true);
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.body.classList.toggle("pk-navs-hidden", !navVisible);
    return () => document.body.classList.remove("pk-navs-hidden");
  }, [navVisible]);
  const navVisibleRef = useRef(navVisible);
  navVisibleRef.current = navVisible;
  useEffect(() => {
    const isHome = /^\/(customer|shop)?\/?$/.test(pathname ?? "/");
    if (!isHome) {
      setNavVisible(true);
      return;
    }
    const scroller = appScroller();
    const root = scroller ?? (typeof document !== "undefined" ? document.documentElement : null);
    if (!root) return;
    let lastTop = root.scrollTop;
    let timeout: number | null = null;
    let lastDirection: "up" | "down" | null = null;
    let hidePending = false;
    const onScroll = () => {
      const now = root.scrollTop;
      const delta = now - lastTop;
      const isHome = /^\/(customer|shop)?\/?$/.test(pathname ?? "/");
      // Only react to a clear direction change to avoid flicker on momentum scroll.
      if (Math.abs(delta) < 4) {
        lastTop = now;
        return;
      }
      const direction = delta > 0 ? "down" : "up";
      if (direction !== lastDirection) {
        lastDirection = direction;
      }
      if (isHome && direction === "down" && navVisibleRef.current && now > 60) {
        // Hide only once; don't re-trigger while already hiding.
        if (!hidePending) {
          hidePending = true;
          requestAnimationFrame(() => {
            setNavVisible(false);
          });
        }
      } else if (direction === "up" && !navVisibleRef.current) {
        setNavVisible(true);
        hidePending = false;
      }
      lastTop = now;
      if (timeout) window.clearTimeout(timeout);
      timeout = window.setTimeout(() => {
        setNavVisible(true);
        hidePending = false;
      }, 4000);
    };
    root.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      root.removeEventListener("scroll", onScroll);
      if (timeout) window.clearTimeout(timeout);
    };
  }, [pathname]);

  // A product or a post pins its own buttons (Add to cart, Write a comment)
  // where the bottom nav would be, as the design shows; so do the cart and
  // checkout (Checkout, Place orders), one order's pages and an open chat, which go back to the list; Notifications and Saved open with a back arrow too.
  // Remember each page so a product page can tell where the buyer came from.
  // A guest's page is also where closing sign-in goes back to.
  useEffect(() => {
    if (!pathname) return;
    notePage(pathname);
    if (role === "guest") rememberSitePage(pathname + window.location.search);
  }, [pathname, role]);
  const focused =
    /^\/(p|post)\//.test(pathname ?? "") || /^\/customer\/orders\/[^/]+/.test(pathname ?? "") || /^\/customer\/chat\/[^/]+/.test(pathname ?? "") || /^\/shop\/chat\/[^/]+/.test(pathname ?? "") || ["/customer/notifications", "/customer/saved", "/saved"].includes(pathname ?? "") || pathname === "/cart" || (pathname ?? "").startsWith("/customer/checkout") || /^\/shop\/(products|orders)\/[^/]+/.test(pathname ?? "") || pathname === "/shop/sales" || pathname === "/shop/verify" || (pathname ?? "").startsWith("/customer/settings/") || (pathname ?? "").startsWith("/shop/settings/") || pathname === "/how-it-works" || pathname === "/contact";

  // Persisted counts only exist in the browser; show none until hydrated.
  const n = (value: number) => (mounted ? value : 0);

  const bottom = navItems(role)
    .map((item) =>
      item.key === "orders" ? { ...item, count: n(orders) }
        : item.key === "messages" ? { ...item, count: n(messages) }
          : item.key === "cart" ? { ...item, count: n(cart) }
            : item
    );

  const ownerName = user ? `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.email : "";
  const sidebar =
    role === "shop_owner" ? (
      <Sidebar
        homeHref="/shop"
        groups={shopSidebar({ orders: n(orders), messages: n(messages), notifications: n(notifications) })}
        user={user ? { name: shop?.name ?? ownerName, subtitle: shop ? ownerName : undefined, avatar: shop?.logo, isShop: Boolean(shop), href: "/shop/my-shop" } : undefined}
      />
    ) : role === "customer" ? (
      <Sidebar
        homeHref="/customer"
        groups={insertCategories(customerSidebar({ orders: n(orders), messages: n(messages), notifications: n(notifications) }), categoryGroup)}
        user={user ? { name: `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.email, subtitle: "Customer", avatar: user.avatar, href: "/customer/settings" } : undefined}
      />
    ) : (
      <Sidebar homeHref="/" groups={[...GUEST_SIDEBAR, ...categoryGroup]} footer={<GuestSidebarCard />} />
    );

  return (
    <AppShell sidebar={sidebar} bottomNav={focused ? undefined : <BottomNav items={bottom} />}>
      <OfflineBar />
      {children}
      <SignInSheet />
      <QuickView />
    </AppShell>
  );
}

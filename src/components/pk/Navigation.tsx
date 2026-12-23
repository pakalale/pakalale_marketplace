"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ElementType, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Icons } from "@/components/icons";
import { useHydrated } from "@/hooks/useHydrated";
import { homeForRole } from "@/lib/authRedirect";
import { useAuthStore } from "@/store/authStore";
import Logo from "@/components/brand/Logo";
import { CountBadge, IconButton } from "./Button";
import { Avatar } from "./Identity";

export type NavRole = "customer" | "shop_owner" | "guest";

export interface NavItem {
  key: string;
  label: string;
  href: string;
  icon: ElementType;
  /** Other paths that count as this tab, e.g. /customer/orders/abc for Orders. */
  match?: string[];
  count?: number;
}

/**
 * The five bottom-nav tabs per role, from the design. Sidebar items start from
 * the same list so the two navigations never disagree about where things are.
 */
export function navItems(role: NavRole): NavItem[] {
  switch (role) {
    case "customer":
      return [
        { key: "home", label: "Home", href: "/customer", icon: Icons.home },
        { key: "markets", label: "Markets", href: "/markets", icon: Icons.markets, match: ["/shops"] },
        { key: "orders", label: "Orders", href: "/customer/orders", icon: Icons.ordersCustomer },
        { key: "messages", label: "Messages", href: "/customer/chat", icon: Icons.messages },
        { key: "account", label: "Account", href: "/customer/settings", icon: Icons.account },
      ];
    case "shop_owner":
      return [
        { key: "home", label: "Home", href: "/shop", icon: Icons.home },
        { key: "orders", label: "Orders", href: "/shop/orders", icon: Icons.ordersShop },
        { key: "products", label: "Products", href: "/shop/products", icon: Icons.products },
        { key: "messages", label: "Messages", href: "/shop/chat", icon: Icons.messages },
        // Phones reach the rest of the shop's tools from My shop.
        { key: "myshop", label: "My shop", href: "/shop/my-shop", icon: Icons.shop, match: ["/shop/analytics", "/shop/sales", "/shop/smart-products", "/shop/settings", "/shop/visitors", "/shop/setup", "/shop/verify"] },
      ];
    case "guest":
      return [
        { key: "home", label: "Home", href: "/", icon: Icons.home },
        { key: "markets", label: "Markets", href: "/markets", icon: Icons.markets, match: ["/shops"] },
        { key: "search", label: "Search", href: "/search", icon: Icons.search },
        { key: "cart", label: "Cart", href: "/cart", icon: Icons.cart },
        { key: "signin", label: "Sign in", href: "/login", icon: Icons.account },
      ];
  }
}

/** Home matches only itself; every other tab also owns the pages beneath it. */
function isActive(item: NavItem, pathname: string, homeHref: string) {
  const path = item.href.split("?")[0];
  if (path === homeHref || path === "/") return pathname === path;
  if (pathname === path || pathname.startsWith(path + "/")) return true;
  return item.match?.some((m) => pathname === m || pathname.startsWith(m + "/")) ?? false;
}

/* ---------------------------------------------------------------- Bottom nav */

export function BottomNav({ items, className }: { items: NavItem[]; className?: string }) {
  const pathname = usePathname() ?? "/";
  const home = items[0]?.href ?? "/";
  return (
    <div className={cn("pk-bottomnav-wrap", className)}>
      <div className="pk-bottomnav-spacer" aria-hidden />
      <nav className="pk-bottomnav" aria-label="Main" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map((item) => {
          const active = isActive(item, pathname, home);
          const Icon = item.icon;
          return (
            <Link
              key={item.key}
              href={item.href}
              className="pk-nav-item"
              aria-current={active ? "page" : undefined}
              aria-label={item.count ? `${item.label}, ${item.count} new` : undefined}
            >
              <span className="pk-nav-pill">
                <Icon className="pk-ico" aria-hidden />
                {!!item.count && <CountBadge count={item.count} />}
              </span>
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

/* ---------------------------------------------------------------- Top bars */

interface TopBarProps {
  /** Inner pages: a title with a back arrow. Home pages: leave out for the logo. */
  title?: string;
  /** Where Back goes when there is no history (opened from a link). */
  backHref?: string;
  /** Home pages: the search field between the logo and the actions. */
  search?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

/** Phone top bar, 56px. Hidden from 1024px, where the desktop bar takes over. */
export function TopBar({ title, backHref, search, actions, className }: TopBarProps) {
  const router = useRouter();
  const back = () => {
    if (window.history.length > 1) router.back();
    else router.replace(backHref ?? "/");
  };
  // The logo opens this person's own home. "/" would send them there too, but by way of a blank page.
  const role = useAuthStore((s) => (s.isAuthenticated ? s.user?.role : undefined));
  const home = useHydrated() && role ? homeForRole(role) : "/";
  return (
    <header className={cn("pk-topbar pk-shell-mobile-only", title && "pk-topbar-back", className)}>
      {title ? (
        <>
          <IconButton icon={Icons.back} label="Back" onClick={back} />
          <h1 className="pk-topbar-title">{title}</h1>
        </>
      ) : (
        <>
          <Link href={home} aria-label="Pakalale home" className="flex flex-none items-center">
            <Logo height={28} />
          </Link>
          {search ?? <span className="flex-1" />}
        </>
      )}
      {actions && <div className="flex flex-none items-center">{actions}</div>}
    </header>
  );
}

/** Desktop top bar, 64px: search in the middle, actions and the account on the right. */
export function TopBarDesktop({ search, actions, title }: { search?: ReactNode; actions?: ReactNode; title?: string }) {
  return (
    <header className="pk-topbar-desktop">
      {title && <h1 className="m-0 text-title-sm font-semibold">{title}</h1>}
      {search ?? <span className="flex-1" />}
      {actions && <div className="ml-auto flex items-center gap-1">{actions}</div>}
    </header>
  );
}

/* ---------------------------------------------------------------- Sidebar */

export interface SidebarGroup {
  heading?: string;
  /** Smaller rows with smaller tiles (the categories under the main items). */
  compact?: boolean;
  items: NavItem[];
}

interface SidebarProps {
  groups: SidebarGroup[];
  /** Logged out: the "Order from local shops" card in place of the user. */
  footer?: ReactNode;
  user?: { name: string; subtitle?: string; avatar?: string | null; isShop?: boolean; href?: string };
  homeHref?: string;
}

/** Desktop navigation: 240px with labels from 1280px, a 72px icon rail at 1024–1279px. */
export function Sidebar({ groups, user, footer, homeHref = "/" }: SidebarProps) {
  const pathname = usePathname() ?? "/";
  const home = groups[0]?.items[0]?.href ?? homeHref;
  return (
    <nav className="pk-sidebar" aria-label="Main">
      <Link href={homeHref} aria-label="Pakalale home" className="pk-side-logo">
        <span className="hidden xl:inline">
          <Logo height={32} />
        </span>
        <span className="xl:hidden">
          <Logo height={24} />
        </span>
      </Link>
      {groups.map((g, gi) => (
        <div key={g.heading ?? gi} className="contents">
          {gi > 0 && !g.heading && <div className="pk-side-sep" aria-hidden />}
          {g.heading && <div className="pk-side-head">{g.heading}</div>}
          {g.items.map((item) => {
            const Icon = item.icon;
            const active = isActive(item, pathname, home);
            return (
              <Link
                key={item.key}
                href={item.href}
                className={cn("pk-side-item", g.compact && "pk-side-item-sm")}
                aria-current={active ? "page" : undefined}
                title={item.label}
              >
                <Icon className="pk-ico" aria-hidden />
                <span className="pk-side-label">{item.label}</span>
                {!!item.count && (
                  <span className="pk-side-n">
                    {item.count > 99 ? "99+" : item.count}
                    <span className="sr-only"> new</span>
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
      {footer && <div className="pk-side-footer mt-auto">{footer}</div>}
      {user && (
        <Link href={user.href ?? "#"} className="pk-side-user hover:bg-[var(--fill-hover)]" title={user.name}>
          <Avatar name={user.name} src={user.avatar} kind={user.isShop ? "shop" : "person"} size="md" />
          {/* Layout lives in the stylesheet: a Tailwind display class here would beat the icon rail's display: none. */}
          <span className="pk-side-user-text">
            <span className="truncate text-sm font-semibold">{user.name}</span>
            {user.subtitle && <span className="truncate text-caption text-ink-muted">{user.subtitle}</span>}
          </span>
        </Link>
      )}
    </nav>
  );
}

/** A card in the desktop right rail: "Popular shops", "Your cart". */
export function RailSection({ title, icon, action, children }: { title: string; icon?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="pk-rail-section">
      <h2 className="pk-rail-title">
        <span className="flex items-center gap-2">
          {icon}
          {title}
        </span>
        {action}
      </h2>
      {children}
    </section>
  );
}

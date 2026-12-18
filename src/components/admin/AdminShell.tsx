"use client";

import { useEffect, useRef, useState, type ElementType } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Activity, BarChart3, Bell, FileText, Flag, ListTree, Megaphone, UsersRound, ExternalLink, LayoutDashboard, LogOut, Menu, Receipt, ScrollText, TrendingUp } from "lucide-react";
import { AppShell, BottomSheet, CountBadge, IconButton, Sidebar, type SidebarGroup } from "@/components/pk";
import { Icons } from "@/components/icons";
import Logo from "@/components/brand/Logo";
import { useAuthStore } from "@/store/authStore";
import { useGlobalSocket } from "@/hooks/useGlobalSocket";
import { ADMIN_ROLE_LABELS, hasAdminPermission, type AdminPermission } from "@/lib/adminPermissions";
import { cn } from "@/lib/utils";

interface AdminNavItem {
  key: string;
  label: string;
  href: string;
  icon: ElementType;
  permission: AdminPermission;
  count?: "verify" | "noReply" | "alerts" | "reports";
  match?: string[];
}

/**
 * The admin area's sections. Only pages that exist are listed; the design's
 * Reports, Disputes, Moderation, Categories, Deals, Broadcasts, Content, Team
 * and Settings join as Phase 8 builds them.
 */
const GROUPS: { heading?: string; items: AdminNavItem[] }[] = [
  { items: [{ key: "dashboard", label: "Dashboard", href: "/admin", icon: LayoutDashboard, permission: "dashboard:read" }] },
  {
    heading: "Queues",
    items: [
      { key: "verify", label: "Verification", href: "/admin/verify", icon: Icons.verified, permission: "shops:read", count: "verify" },
      { key: "reports", label: "Reports", href: "/admin/reports", icon: Flag, permission: "reports:read", count: "reports" },
      { key: "noreply", label: "No reply", href: "/admin/orders?filter=no_reply", icon: Icons.time, permission: "transactions:read", count: "noReply" },
    ],
  },
  {
    heading: "Manage",
    items: [
      { key: "shops", label: "Shops", href: "/admin/shops", icon: Icons.shop, permission: "shops:read" },
      { key: "users", label: "Users", href: "/admin/users", icon: Icons.users, permission: "users:read" },
      { key: "orders", label: "Orders", href: "/admin/orders", icon: Icons.ordersShop, permission: "transactions:read" },
      { key: "markets", label: "Markets", href: "/admin/locations", icon: Icons.markets, permission: "locations:read" },
      { key: "categories", label: "Categories", href: "/admin/categories", icon: ListTree, permission: "catalogue:read" },
      { key: "deals", label: "Deals and banners", href: "/admin/deals", icon: Icons.deals, permission: "catalogue:read" },
      { key: "broadcasts", label: "Broadcasts", href: "/admin/broadcasts", icon: Megaphone, permission: "broadcasts:send" },
    ],
  },
  {
    heading: "Insight",
    items: [
      { key: "analytics", label: "Analytics", href: "/admin/analytics", icon: BarChart3, permission: "dashboard:read" },
      { key: "revenue", label: "Revenue", href: "/admin/revenue", icon: TrendingUp, permission: "revenue:read" },
      { key: "transactions", label: "Transactions", href: "/admin/transactions", icon: Receipt, permission: "transactions:read" },
      { key: "content", label: "Content pages", href: "/admin/content", icon: FileText, permission: "catalogue:read" },
      { key: "missed", label: "Missed searches", href: "/admin/opportunities", icon: Activity, permission: "dashboard:read" },
    ],
  },
  {
    heading: "Admin",
    items: [
      { key: "alerts", label: "Alerts", href: "/admin/notifications", icon: Bell, permission: "notifications:read", count: "alerts" },
      { key: "team", label: "Team and roles", href: "/admin/team", icon: UsersRound, permission: "users:read" },
      { key: "logs", label: "Audit log", href: "/admin/logs", icon: ScrollText, permission: "logs:read" },
      { key: "settings", label: "Settings", href: "/admin/settings", icon: Icons.settings, permission: "dashboard:read" },
    ],
  },
];

type Counts = { verify: number; noReply: number; alerts: number; reports: number };

function clockNow() {
  return new Date().toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Africa/Lusaka" }).replace(",", "");
}

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, hasCheckedSession, validateSession, login, logout } = useAuthStore();
  useGlobalSocket(user?.id);
  const pathname = usePathname() ?? "/admin";
  const router = useRouter();
  const ran = useRef(false);
  const [counts, setCounts] = useState<Counts>({ verify: 0, noReply: 0, alerts: 0, reports: 0 });
  const [more, setMore] = useState(false);
  // Only the browser knows the time to show; the server render is the loading screen.
  const [now, setNow] = useState<string | null>(() => (typeof window === "undefined" ? null : clockNow()));

  // Restore the session from the cookie when nothing is saved in this browser.
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    void (async () => {
      const ok = await validateSession();
      if (ok) return;
      const res = await fetch("/api/auth/me").catch(() => null);
      if (res?.ok) {
        const data = await res.json();
        if (data.user) login(data.user);
      }
    })();
  }, [login, validateSession]);

  useEffect(() => {
    if (hasCheckedSession && !isAuthenticated) {
      sessionStorage.setItem("redirectAfterLogin", pathname);
      router.replace("/login");
    } else if (hasCheckedSession && user && user.role !== "admin") {
      router.replace(user.role === "shop_owner" ? "/shop" : "/customer");
    }
  }, [hasCheckedSession, isAuthenticated, user, pathname, router]);

  const role = user?.adminRole || "super_admin";
  useEffect(() => {
    if (!isAuthenticated || user?.role !== "admin") return;
    const load = () =>
      Promise.all([
        hasAdminPermission(role, "dashboard:read") ? fetch("/api/admin/dashboard").then((r) => (r.ok ? r.json() : null)).catch(() => null) : null,
        hasAdminPermission(role, "notifications:read") ? fetch("/api/admin/notifications").then((r) => (r.ok ? r.json() : null)).catch(() => null) : null,
      ]).then(([dash, alerts]) => {
        setCounts({ verify: dash?.queues?.verify?.count ?? 0, noReply: dash?.queues?.noReply?.count ?? 0, alerts: alerts?.count ?? 0, reports: dash?.queues?.reports?.count ?? 0 });
        setNow(clockNow());
      });
    void load();
    const tick = () => void load();
    // Pages that change a queue (verifying a shop, cancelling an order) ask for fresh counts.
    window.addEventListener("admin-alerts-refresh", tick);
    const interval = window.setInterval(tick, 60_000);
    return () => {
      window.removeEventListener("admin-alerts-refresh", tick);
      window.clearInterval(interval);
    };
  }, [isAuthenticated, user?.role, role]);

  if (!hasCheckedSession || !isAuthenticated || !user || user.role !== "admin") {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg" aria-busy="true" aria-label="Loading admin">
        <Logo height={32} />
      </div>
    );
  }

  const groups: SidebarGroup[] = GROUPS.map((g) => ({
    heading: g.heading,
    items: g.items
      .filter((i) => hasAdminPermission(role, i.permission))
      .map((i) => ({ key: i.key, label: i.label, href: i.href, icon: i.icon, match: i.match, count: i.count ? counts[i.count] : undefined })),
  })).filter((g) => g.items.length > 0);
  const name = `${user.firstName} ${user.lastName ?? ""}`.trim();

  const signOut = () => {
    logout();
    router.replace("/");
  };

  const bottom = [
    { key: "home", label: "Home", href: "/admin", icon: LayoutDashboard },
    { key: "verify", label: "Verify", href: "/admin/verify", icon: Icons.verified, count: counts.verify },
    { key: "orders", label: "Orders", href: "/admin/orders", icon: Icons.ordersShop, count: counts.noReply },
    { key: "reports", label: "Reports", href: "/admin/reports", icon: Flag, count: counts.reports },
  ];
  const isOn = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname === href.split("?")[0] || pathname.startsWith(href.split("?")[0] + "/"));

  return (
    <AppShell
      sidebar={<Sidebar groups={groups} homeHref="/admin" user={{ name, subtitle: ADMIN_ROLE_LABELS[role] ?? "Administrator", avatar: user.avatar }} />}
      topBar={
        <header className="pk-topbar pk-shell-mobile-only">
          <Link href="/admin" aria-label="Admin home" className="flex flex-none items-center gap-2">
            <Logo height={28} />
            <span className="rounded-full bg-[#002583] px-2 py-0.5 text-caption font-semibold text-white">Admin</span>
          </Link>
          <span className="flex-1" />
          <IconButton icon={Bell} label="Alerts" href="/admin/notifications" dot={counts.alerts > 0} />
        </header>
      }
      desktopTopBar={
        <header className="pk-topbar-desktop">
          <span className="rounded-full bg-[#002583] px-2 py-0.5 text-caption font-semibold text-white">Admin</span>
          <span className="flex-1" />
          {now && <span className="text-body-sm text-ink-muted">{now}</span>}
          <IconButton icon={Bell} label="Alerts" href="/admin/notifications" dot={counts.alerts > 0} />
          <Link href="/" className="flex min-h-11 items-center gap-1.5 px-2 text-body font-semibold text-ink-brand">
            <ExternalLink className="h-5 w-5" aria-hidden />
            Open the app
          </Link>
          <IconButton icon={LogOut} label="Sign out" onClick={signOut} />
        </header>
      }
      bottomNav={
        <div className="pk-bottomnav-wrap">
          <div className="pk-bottomnav-spacer" aria-hidden />
          <nav className="pk-bottomnav" aria-label="Admin" style={{ gridTemplateColumns: "repeat(5, minmax(0, 1fr))" }}>
            {bottom.map((item) => (
              <Link key={item.key} href={item.href} className="pk-nav-item" aria-current={isOn(item.href) ? "page" : undefined}>
                <span className="pk-nav-pill">
                  <item.icon className="pk-ico" aria-hidden />
                  {!!item.count && <CountBadge count={item.count} />}
                </span>
                <span>{item.label}</span>
              </Link>
            ))}
            <button type="button" className="pk-nav-item" onClick={() => setMore(true)}>
              <span className="pk-nav-pill">
                <Menu className="pk-ico" aria-hidden />
              </span>
              <span>More</span>
            </button>
          </nav>
        </div>
      }
    >
      {children}
      <BottomSheet open={more} onOpenChange={setMore} title="Admin">
        <div className="flex flex-col gap-4 pb-4">
          {groups.map((g, gi) => (
            <div key={g.heading ?? gi} className="flex flex-col">
              {g.heading && <p className="m-0 px-1 pb-1 text-caption font-semibold uppercase text-ink-muted">{g.heading}</p>}
              {g.items.map((i) => (
                <Link key={i.key} href={i.href} onClick={() => setMore(false)} className={cn("flex min-h-12 items-center gap-3 rounded-[var(--radius-md)] px-2 text-body", isOn(i.href) ? "bg-brand-soft font-semibold text-ink-brand" : "text-ink")}>
                  <i.icon className="h-5 w-5" aria-hidden />
                  <span className="flex-1">{i.label}</span>
                  {!!i.count && <CountBadge count={i.count} />}
                </Link>
              ))}
            </div>
          ))}
          <Link href="/" className="flex min-h-12 items-center gap-3 px-2 text-body text-ink">
            <ExternalLink className="h-5 w-5" aria-hidden />
            Open the app
          </Link>
          <button type="button" onClick={signOut} className="flex min-h-12 items-center gap-3 px-2 text-left text-body text-ink">
            <LogOut className="h-5 w-5" aria-hidden />
            Sign out
          </button>
        </div>
      </BottomSheet>
    </AppShell>
  );
}

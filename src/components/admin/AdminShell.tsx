"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuthStore } from "@/store/authStore";
import { useGlobalSocket } from "@/hooks/useGlobalSocket";
import { useTheme } from "@/components/theme/ThemeProvider";
import {
  LayoutDashboard,
  Store,
  Users,
  Receipt,
  MapPin,
  TrendingUp,
  ScrollText,
  LogOut,
  Shield,
  Menu,
  Bell,
  AlertTriangle,
  Activity,
  CheckCircle2,
  RefreshCw,
  X,
  Search,
  Sun,
  Moon,
  ExternalLink,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import BrandLogo from "@/components/BrandLogo";
import { ADMIN_ROLE_LABELS, hasAdminPermission, type AdminPermission } from "@/lib/adminPermissions";
import { formatTimeAgo } from "@/lib/formatTime";

interface NavItem {
  id: string;
  label: string;
  icon: React.ElementType;
  href: string;
  permission: AdminPermission;
  group: "overview" | "queues" | "manage" | "insight";
}

const navItems: NavItem[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, href: "/admin", permission: "dashboard:read", group: "overview" },
  { id: "shops", label: "Shop Verification", icon: Store, href: "/admin/shops", permission: "shops:read", group: "queues" },
  { id: "transactions", label: "Transactions", icon: Receipt, href: "/admin/transactions", permission: "transactions:read", group: "queues" },
  { id: "notifications", label: "Notifications", icon: Bell, href: "/admin/notifications", permission: "notifications:read", group: "queues" },
  { id: "users", label: "Users & Roles", icon: Users, href: "/admin/users", permission: "users:read", group: "manage" },
  { id: "locations", label: "Locations", icon: MapPin, href: "/admin/locations", permission: "locations:read", group: "manage" },
  { id: "revenue", label: "Revenue", icon: TrendingUp, href: "/admin/revenue", permission: "revenue:read", group: "insight" },
  { id: "opportunities", label: "Missed Opportunities", icon: Activity, href: "/admin/opportunities", permission: "dashboard:read", group: "insight" },
  { id: "logs", label: "Audit Log", icon: ScrollText, href: "/admin/logs", permission: "logs:read", group: "insight" },
];

const GROUP_LABELS: Record<NavItem["group"], string> = {
  overview: "",
  queues: "Queues & Operations",
  manage: "Manage",
  insight: "Insights & Audit",
};

interface AdminAlert {
  id: string;
  kind: string;
  title: string;
  message: string;
  href: string;
  severity: "warning" | "error" | "info";
  timestamp: string;
}

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, hasCheckedSession, validateSession, login, logout } = useAuthStore();
  useGlobalSocket(user?.id);
  const { theme, toggleTheme } = useTheme();
  const pathname = usePathname();
  const router = useRouter();
  const hasRunValidation = useRef(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [alerts, setAlerts] = useState<AdminAlert[]>([]);
  const [alertCount, setAlertCount] = useState(0);
  const [pendingVerifications, setPendingVerifications] = useState(0);
  const [alertError, setAlertError] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");
  const [searchScope, setSearchScope] = useState<"shops" | "users" | "transactions">("shops");

  const refreshAdminAlerts = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/notifications");
      if (!response.ok) throw new Error("Failed to load admin alerts");
      const data = await response.json();
      setAlerts(data.alerts || []);
      setAlertCount(data.count || 0);
      setPendingVerifications(data.pendingVerifications || 0);
      setAlertError(false);
    } catch {
      setAlertError(true);
    }
  }, []);

  useEffect(() => {
    if (hasRunValidation.current) return;
    hasRunValidation.current = true;

    async function syncSession() {
      const ok = await validateSession();
      if (!ok) {
        const res = await fetch("/api/auth/me").catch(() => null);
        if (res?.ok) {
          const data = await res.json();
          if (data.user) {
            login(data.user);
          }
        }
      }
    }

    syncSession();
  }, [login, validateSession]);

  useEffect(() => {
    if (hasCheckedSession && !isAuthenticated) {
      sessionStorage.setItem("redirectAfterLogin", pathname);
      router.replace("/login");
    }
  }, [hasCheckedSession, isAuthenticated, pathname, router]);

  useEffect(() => {
    if (hasCheckedSession && isAuthenticated && user && user.role !== "admin") {
      router.replace(user.role === "shop_owner" ? "/shop/feed" : "/customer");
    }
  }, [hasCheckedSession, isAuthenticated, user, router]);

  useEffect(() => {
    if (
      !isAuthenticated ||
      user?.role !== "admin" ||
      !hasAdminPermission(user.adminRole, "notifications:read")
    ) return;

    const refresh = () => void refreshAdminAlerts();
    refresh();
    window.addEventListener("admin-alerts-refresh", refresh);
    const interval = window.setInterval(refresh, notifOpen ? 15_000 : 60_000);
    return () => {
      window.removeEventListener("admin-alerts-refresh", refresh);
      window.clearInterval(interval);
    };
  }, [isAuthenticated, user?.role, user?.adminRole, pathname, notifOpen, refreshAdminAlerts]);

  if (!hasCheckedSession) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <Shield className="h-8 w-8 animate-pulse text-brand mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">Loading admin panel...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !user || user.role !== "admin") {
    return null;
  }

  const adminRole = user.adminRole || "super_admin";
  const visibleNavItems = navItems.filter((item) =>
    hasAdminPermission(adminRole, item.permission)
  );

  const isActive = (href: string) => {
    if (href === "/admin") return pathname === "/admin";
    return pathname.startsWith(href);
  };

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = globalSearch.trim();
    const base =
      searchScope === "users"
        ? "/admin/users"
        : searchScope === "transactions"
          ? "/admin/transactions"
          : "/admin/shops?status=all";
    if (!q) {
      router.push(base);
      return;
    }
    const joiner = base.includes("?") ? "&" : "?";
    router.push(`${base}${joiner}search=${encodeURIComponent(q)}`);
  };

  const badgeCountFor = (id: string) => {
    if (id === "shops" && pendingVerifications > 0) return pendingVerifications;
    if (id === "notifications" && alertCount > 0) return alertCount;
    return 0;
  };

  const renderNavGroups = (onNavigate?: () => void) => {
    const groups: NavItem["group"][] = ["overview", "queues", "manage", "insight"];
    return groups.map((group) => {
      const items = visibleNavItems.filter((item) => item.group === group);
      if (items.length === 0) return null;
      return (
        <div key={group} className="space-y-0.5">
          {GROUP_LABELS[group] && (
            <p className="px-3 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {GROUP_LABELS[group]}
            </p>
          )}
          {items.map((item) => {
            const count = badgeCountFor(item.id);
            const active = isActive(item.href);
            return (
              <Link
                key={item.id}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
                  active
                    ? "bg-brand-soft text-brand font-semibold"
                    : "text-foreground/80 hover:text-foreground hover:bg-muted"
                )}
              >
                <item.icon className="h-4 w-4 shrink-0" />
                <span className="truncate flex-1">{item.label}</span>
                {count > 0 && (
                  <span className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-destructive text-white text-[11px] font-semibold flex items-center justify-center tabular-nums">
                    {count > 99 ? "99+" : count}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      );
    });
  };

  return (
    <div className="min-h-screen bg-background flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex sticky top-0 h-screen w-64 bg-card border-r border-border flex-col shrink-0">
        <div className="p-4 border-b border-border flex flex-col items-start gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <Link href="/" aria-label="Pakalale Market home" className="inline-flex items-center">
              <BrandLogo className="h-7" priority />
            </Link>
            <Badge className="bg-primary text-primary-foreground text-[10px] font-semibold px-2 py-0.5 rounded-full">
              Admin
            </Badge>
          </div>
          <p className="text-[11px] text-muted-foreground">
            {ADMIN_ROLE_LABELS[adminRole] || "Administrator"}
          </p>
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto p-3 space-y-1">
          {renderNavGroups()}
        </nav>

        <div className="shrink-0 p-3 border-t border-border bg-card">
          <div className="flex items-center gap-2.5 px-2.5 py-2 mb-1.5 rounded-lg bg-muted/50">
            <div className="h-8 w-8 rounded-full bg-brand-soft flex items-center justify-center text-xs font-bold text-brand shrink-0">
              {user.firstName?.charAt(0)}
              {user.lastName?.charAt(0)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold truncate">
                {user.firstName} {user.lastName}
              </p>
              <p className="text-[10px] text-muted-foreground truncate">{user.email}</p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-muted-foreground hover:text-foreground"
            onClick={() => {
              logout();
              router.push("/");
            }}
          >
            <LogOut className="h-4 w-4 mr-2" />
            Logout
          </Button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (Global search, mode toggle, alerts, mobile menu) */}
        <header className="sticky top-0 z-40 bg-card/95 backdrop-blur-lg border-b border-border">
          <div className="flex items-center justify-between gap-3 px-4 h-16">
            <div className="flex items-center gap-2 lg:hidden shrink-0">
              <BrandLogo className="h-7" />
              <Badge className="bg-primary text-primary-foreground text-[10px] font-semibold px-1.5 py-0">
                Admin
              </Badge>
            </div>

            {/* Global Admin Search */}
            <form
              onSubmit={handleGlobalSearch}
              className="hidden sm:flex items-center flex-1 max-w-xl bg-muted/70 border border-border rounded-xl px-3 h-10 gap-2 focus-within:border-brand/50"
            >
              <Search className="h-4 w-4 text-muted-foreground shrink-0" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search shops, users, transactions or references..."
                className="flex-1 min-w-0 bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
                aria-label="Global admin search"
              />
              <select
                value={searchScope}
                onChange={(e) => setSearchScope(e.target.value as "shops" | "users" | "transactions")}
                aria-label="Search target"
                className="bg-card border border-border rounded-md px-2 py-1 text-[11px] font-medium text-foreground focus:outline-none"
              >
                <option value="shops">Shops</option>
                <option value="users">Users</option>
                <option value="transactions">Orders</option>
              </select>
            </form>

            <div className="flex items-center gap-1.5 ml-auto">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={toggleTheme}
                aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                className="h-9 w-9"
              >
                {theme === "dark" ? (
                  <Sun className="h-4 w-4 text-primary" />
                ) : (
                  <Moon className="h-4 w-4 text-brand" />
                )}
              </Button>

              <Button
                variant="ghost"
                size="icon"
                aria-label="Admin notifications"
                className="relative h-9 w-9"
                onClick={() => setNotifOpen(true)}
              >
                <Bell className="h-4 w-4" />
                {alertCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-bold text-white tabular-nums">
                    {alertCount > 99 ? "99+" : alertCount}
                  </span>
                )}
              </Button>

              <Link
                href="/"
                className="hidden md:inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open the app
              </Link>

              <Button
                variant="ghost"
                size="icon"
                aria-label="Open menu"
                className="h-9 w-9 lg:hidden"
                onClick={() => setSidebarOpen(true)}
              >
                <Menu className="h-5 w-5" />
              </Button>
            </div>
          </div>
        </header>

        {/* Mobile Sidebar */}
        <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
          <SheetContent side="left" className="h-full w-72 p-0 flex flex-col">
            <SheetTitle className="shrink-0 px-4 py-4 border-b border-border text-left flex items-center gap-2">
              <BrandLogo className="h-7" />
              <Badge className="bg-primary text-primary-foreground text-[10px] font-semibold px-2 py-0">
                Admin
              </Badge>
            </SheetTitle>
            <nav className="flex-1 min-h-0 overflow-y-auto p-3 space-y-1">
              {renderNavGroups(() => setSidebarOpen(false))}
            </nav>
            <div className="shrink-0 border-t border-border p-3 bg-card space-y-2">
              <button
                type="button"
                onClick={toggleTheme}
                className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium bg-muted/60 hover:bg-muted transition-colors"
              >
                <span className="flex items-center gap-2">
                  {theme === "dark" ? <Sun className="h-4 w-4 text-primary" /> : <Moon className="h-4 w-4 text-brand" />}
                  {theme === "dark" ? "Light Mode" : "Dark Mode"}
                </span>
                <span className="text-[10px] text-muted-foreground uppercase">{theme}</span>
              </button>
              <Link
                href="/"
                onClick={() => setSidebarOpen(false)}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                <ExternalLink className="h-4 w-4" />
                Open Storefront
              </Link>
              <button
                onClick={() => {
                  logout();
                  router.push("/");
                  setSidebarOpen(false);
                }}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                <LogOut className="h-4 w-4" />
                Logout
              </button>
            </div>
          </SheetContent>
        </Sheet>

        {/* Notifications Drawer */}
        <Sheet open={notifOpen} onOpenChange={setNotifOpen}>
          <SheetContent side="right" showCloseButton={false} className="w-80 sm:w-96 p-0">
            <SheetTitle className="px-4 py-3.5 border-b border-border flex items-center justify-between">
              <span className="flex items-center gap-2 text-sm font-bold">
                <Bell className="h-4 w-4 text-brand" />
                Admin Alerts ({alertCount})
              </span>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Refresh admin alerts"
                  onClick={() => void refreshAdminAlerts()}
                >
                  <RefreshCw className="h-4 w-4" />
                </Button>
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  className="p-1 rounded hover:bg-muted"
                  aria-label="Close admin alerts"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </SheetTitle>
            <div className="p-3 space-y-2 overflow-y-auto max-h-[calc(100vh-4rem)]">
              {alertError ? (
                <div className="py-8 text-center text-muted-foreground">
                  <p className="text-xs">Could not load admin alerts.</p>
                  <Button size="sm" variant="outline" className="mt-3" onClick={() => void refreshAdminAlerts()}>
                    Try again
                  </Button>
                </div>
              ) : alerts.length === 0 ? (
                <div className="py-12 text-center text-muted-foreground">
                  <CheckCircle2 className="h-8 w-8 mx-auto mb-2 opacity-40" />
                  <p className="text-xs">No unresolved alerts right now.</p>
                </div>
              ) : (
                alerts.map((alert) => (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => {
                      setNotifOpen(false);
                      router.push(alert.href);
                    }}
                    className="w-full text-left p-3 rounded-lg border border-border bg-card hover:border-primary/40 transition-colors space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold flex items-center gap-1.5">
                        <AlertTriangle
                          className={cn(
                            "h-3.5 w-3.5 shrink-0",
                            alert.severity === "error"
                              ? "text-destructive"
                              : alert.severity === "warning"
                              ? "text-warning"
                              : "text-brand"
                          )}
                        />
                        {alert.title}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {formatTimeAgo(alert.timestamp)}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">{alert.message}</p>
                  </button>
                ))
              )}
              {alerts.length > 0 && (
                <Link
                  href="/admin/notifications"
                  onClick={() => setNotifOpen(false)}
                  className="block rounded-lg px-3 py-2 text-center text-xs font-medium text-brand hover:bg-muted"
                >
                  View notification center
                </Link>
              )}
            </div>
          </SheetContent>
        </Sheet>

        {/* Page Content */}
        <main className="flex-1 overflow-auto">{children}</main>
      </div>
    </div>
  );
}

"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Users,
  Store,
  Package,
  Receipt,
  TrendingUp,
  Clock,
  CheckCircle,
  XCircle,
  Loader2,
  ShieldAlert,
  MapPin,
  ArrowRight,
  ScrollText,
  ChevronRight,
  AlertTriangle,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TrendBarChart } from "@/components/admin/AdminCharts";
import { formatTimeAgo } from "@/lib/formatTime";
import { useOnlineStore } from "@/store/onlineStore";
import { useAuthStore } from "@/store/authStore";
import { hasAdminPermission } from "@/lib/adminPermissions";

type Period = "daily" | "weekly" | "monthly" | "yearly";
type OnlineRole = "shop_owner" | "customer" | "admin";

interface OnlineUser {
  id: string;
  name: string;
  role: OnlineRole;
}

interface AdminStats {
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  totalShops: number;
  totalProducts: number;
  pendingShops: number;
  verifiedShops: number;
  rejectedShops: number;
  suspendedShops: number;
  customers: number;
  shopOwners: number;
  admins: number;
  totalTransactions: number;
  transactionPeriods: {
    today: { count: number; amount: number };
    last7Days: { count: number; amount: number };
    thisMonth: { count: number; amount: number };
  };
  successfulTransactions: number;
  pendingTransactions: number;
  failedTransactions: number;
  refundedTransactions: number;
  totalGmv: number;
  totalPlatformRevenue: number;
  commissionRate: number;
  period: Period;
  trends: Array<{
    label: string;
    revenue: number;
    gmv: number;
    transactions: number;
    newUsers: number;
    newShops: number;
  }>;
  topShops: Array<{
    id: string;
    name: string;
    locationId: string;
    totalSales: number;
    totalRevenue: number;
    rating: number;
  }>;
  popularProducts: Array<{
    id: string;
    name: string;
    category: string;
    price: number;
    soldCount: number;
    views: number;
    shopName: string;
  }>;
  recentTransactions: Array<{
    id: string;
    reference: string;
    buyerName: string;
    shopName: string;
    amount: number;
    paymentMethod: string;
    status: string;
    createdAt: string;
  }>;
  recentShops: Array<{
    id: string;
    name: string;
    status: string;
    locationId: string;
    createdAt: string;
  }>;
  recentActivities: Array<{
    id: string;
    adminName: string;
    action: string;
    targetLabel: string;
    createdAt: string;
  }>;
}

export default function AdminDashboard() {
  const router = useRouter();
  const onlineUserIds = useOnlineStore((state) => state.onlineUserIds);
  const onlineUserCount = onlineUserIds.size;
  const adminUser = useAuthStore((state) => state.user);
  const canReadUsers = hasAdminPermission(adminUser?.adminRole, "users:read");
  const onlineUserIdsKey = [...onlineUserIds].sort().join(",");
  const [onlineUserData, setOnlineUserData] = useState<{
    idsKey: string;
    users: OnlineUser[];
  } | null>(null);
  const [onlineUsersErrorKey, setOnlineUsersErrorKey] = useState<string | null>(null);
  const onlineUsers = onlineUserData?.idsKey === onlineUserIdsKey ? onlineUserData.users : [];
  const onlineUsersLoading =
    canReadUsers &&
    onlineUserCount > 0 &&
    onlineUserData?.idsKey !== onlineUserIdsKey &&
    onlineUsersErrorKey !== onlineUserIdsKey;
  const onlineUsersError = !!onlineUserIdsKey && onlineUsersErrorKey === onlineUserIdsKey;
  const [period, setPeriod] = useState<Period>("monthly");
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!canReadUsers || !onlineUserIdsKey) return;

    let active = true;
    fetch("/api/admin/online-users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userIds: onlineUserIdsKey.split(",") }),
    })
      .then((response) => {
        if (!response.ok) throw new Error("Failed to fetch online users");
        return response.json();
      })
      .then((data: { users: OnlineUser[] }) => {
        if (active) {
          setOnlineUserData({ idsKey: onlineUserIdsKey, users: data.users });
          setOnlineUsersErrorKey(null);
        }
      })
      .catch(() => {
        if (active) setOnlineUsersErrorKey(onlineUserIdsKey);
      });

    return () => {
      active = false;
    };
  }, [onlineUserIdsKey, canReadUsers]);

  useEffect(() => {
    let active = true;
    fetch(`/api/admin/stats?period=${period}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active) {
          setStats(data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [period]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-brand" />
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="p-6 text-center text-muted-foreground">
        Failed to load dashboard statistics
      </div>
    );
  }

  const statCards = [
    { label: "Registered Users", value: stats.totalUsers.toLocaleString(), sub: `${stats.activeUsers} enabled (not suspended) · ${stats.suspendedUsers} suspended`, icon: Users, color: "text-blue-500", href: "/admin/users" },
    { label: "Total Shops", value: stats.totalShops.toLocaleString(), sub: `${stats.verifiedShops} verified · ${stats.pendingShops} pending`, icon: Store, color: "text-emerald-500", href: "/admin/shops?status=all" },
    { label: "Products Listed", value: stats.totalProducts.toLocaleString(), sub: "Active catalog items · view verified shops", icon: Package, color: "text-purple-500", href: "/admin/shops?status=verified" },
    { label: "Total Transactions", value: stats.totalTransactions.toLocaleString(), sub: `${stats.successfulTransactions} paid · ${stats.pendingTransactions} pending`, icon: Receipt, color: "text-amber-500", href: "/admin/transactions" },
    { label: "Platform Revenue", value: `K${stats.totalPlatformRevenue.toLocaleString()}`, sub: `GMV K${stats.totalGmv.toLocaleString()} (${Math.round(stats.commissionRate * 100)}%)`, icon: TrendingUp, color: "text-brand", href: "/admin/revenue" },
    { label: "Pending Verifications", value: stats.pendingShops.toLocaleString(), sub: `${stats.rejectedShops} rejected · ${stats.suspendedShops} suspended`, icon: Clock, color: "text-orange-500", href: "/admin/shops?status=pending" },
  ];

  const onlineUserGroups: Array<{ role: OnlineRole; label: string }> = [
    { role: "shop_owner", label: "Shop Owners" },
    { role: "customer", label: "Customers" },
    { role: "admin", label: "Admins" },
  ];

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const firstName = adminUser?.firstName || "Admin";

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {greeting}, {firstName}
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Here&apos;s what needs the team today across Pakalale Marketplace.
          </p>
        </div>

        {/* Quick Actions */}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => router.push("/admin/shops?status=pending")}>
            <Clock className="h-3.5 w-3.5 mr-1 text-warning" />
            Review Shops ({stats.pendingShops})
          </Button>
          <Button size="sm" variant="outline" onClick={() => router.push("/admin/locations")}>
            <MapPin className="h-3.5 w-3.5 mr-1 text-brand" />
            Locations
          </Button>
          <Button size="sm" variant="outline" onClick={() => router.push("/admin/transactions")}>
            <Receipt className="h-3.5 w-3.5 mr-1 text-success" />
            Transactions
          </Button>
          <Button size="sm" variant="outline" onClick={() => router.push("/admin/users")}>
            <Users className="h-3.5 w-3.5 mr-1 text-info" />
            Users &amp; Roles
          </Button>
        </div>
      </div>

      {/* Attention Queue Strip (inspired by Admin Design) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Link
          href="/admin/shops?status=pending"
          className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Card className="h-full bg-card border-border transition-colors hover:border-primary/40">
            <CardContent className="p-4 flex items-center gap-3">
              <span className="h-10 w-10 rounded-xl bg-warning-soft text-warning flex items-center justify-center shrink-0">
                <Store className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">Shops to verify</p>
                <div className="flex items-baseline gap-2">
                  <span className="text-xl font-bold tabular-nums">{stats.pendingShops}</span>
                  <span className="text-[11px] text-muted-foreground truncate">
                    {stats.verifiedShops} verified
                  </span>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
            </CardContent>
          </Card>
        </Link>

        <Link
          href="/admin/transactions?status=pending"
          className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Card className="h-full bg-card border-border transition-colors hover:border-primary/40">
            <CardContent className="p-4 flex items-center gap-3">
              <span className="h-10 w-10 rounded-xl bg-info-soft text-info flex items-center justify-center shrink-0">
                <Clock className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">Pending transactions</p>
                <div className="flex items-baseline gap-2">
                  <span className="text-xl font-bold tabular-nums">{stats.pendingTransactions}</span>
                  <span className="text-[11px] text-muted-foreground truncate">
                    awaiting settlement
                  </span>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
            </CardContent>
          </Card>
        </Link>

        <Link
          href="/admin/transactions?status=failed"
          className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Card className="h-full bg-card border-border transition-colors hover:border-primary/40">
            <CardContent className="p-4 flex items-center gap-3">
              <span className="h-10 w-10 rounded-xl bg-danger-soft text-destructive flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">Failed / Refunded</p>
                <div className="flex items-baseline gap-2">
                  <span className="text-xl font-bold tabular-nums">
                    {stats.failedTransactions + stats.refundedTransactions}
                  </span>
                  <span className="text-[11px] text-muted-foreground truncate">
                    {stats.failedTransactions} failed · {stats.refundedTransactions} refunded
                  </span>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
            </CardContent>
          </Card>
        </Link>

        <button
          type="button"
          onClick={() => document.getElementById("currently-online")?.scrollIntoView({ behavior: "smooth" })}
          className="rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`Jump to currently online users, ${onlineUserCount}`}
        >
          <Card title="Unique signed-in users with an active Socket.IO connection" className="h-full bg-card border-border transition-colors hover:border-primary/40">
            <CardContent className="p-4 flex items-center gap-3">
              <span className="h-10 w-10 rounded-xl bg-success-soft text-success flex items-center justify-center shrink-0">
                <Users className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">Online Now</p>
                <div className="flex items-baseline gap-2">
                  <span className="text-xl font-bold tabular-nums">{onlineUserCount.toLocaleString()}</span>
                  <span className="text-[11px] text-success flex items-center gap-1 truncate">
                    <span className="h-1.5 w-1.5 rounded-full bg-success" />
                    Live
                  </span>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
            </CardContent>
          </Card>
        </button>
      </div>

      {/* Platform KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {statCards.map((card) => (
          <Link
            key={card.label}
            href={card.href}
            className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Card className="h-full bg-card border-border transition-colors hover:border-primary/30">
              <CardContent className="p-4">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-medium text-muted-foreground">{card.label}</span>
                  <card.icon className={`h-4 w-4 ${card.color}`} />
                </div>
                <p className="text-2xl font-bold tabular-nums">{card.value}</p>
                <p className="text-[11px] text-muted-foreground mt-1">{card.sub}</p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { label: "Today", totals: stats.transactionPeriods.today },
          { label: "Last 7 days", totals: stats.transactionPeriods.last7Days },
          { label: "This month", totals: stats.transactionPeriods.thisMonth },
        ].map(({ label, totals }) => (
          <Card key={label} className="bg-card border-border">
            <CardContent className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Transactions · {label}</p>
              <p className="text-2xl font-bold mt-1">{totals.count.toLocaleString()}</p>
              <p className="text-[11px] text-muted-foreground mt-1">
                Gross order value (all statuses): K{totals.amount.toLocaleString()}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card id="currently-online" className="scroll-mt-20 bg-card border-border">
        <CardContent className="p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold">Currently Online</h2>
            <Badge variant="secondary">{onlineUserCount} online</Badge>
          </div>
          {!canReadUsers ? (
            <p className="text-xs text-muted-foreground">
              User details are only available to admins with user-reading access.
            </p>
          ) : onlineUsersError ? (
            <p className="text-xs text-destructive">Failed to load online user details.</p>
          ) : onlineUsersLoading ? (
            <p className="text-xs text-muted-foreground">Loading online users...</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {onlineUserGroups.map((group) => {
                const users = onlineUsers
                  .filter((onlineUser) => onlineUser.role === group.role)
                  .sort((a, b) => a.name.localeCompare(b.name));

                return (
                  <section key={group.role} className="rounded-lg border border-border p-3">
                    <Link
                      href={`/admin/users?role=${group.role}`}
                      className="mb-2 flex items-center justify-between rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <h3 className="text-xs font-semibold">{group.label}</h3>
                      <span className="text-[10px] text-muted-foreground">{users.length}</span>
                    </Link>
                    {users.length === 0 ? (
                      <p className="text-[11px] text-muted-foreground">No one online</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {users.map((onlineUser) => (
                          <li key={onlineUser.id} className="text-xs truncate">
                            <Link
                              href={`/admin/users?role=${onlineUser.role}&search=${encodeURIComponent(onlineUser.id)}`}
                              className="hover:text-brand hover:underline"
                            >
                              {onlineUser.name || "Unnamed user"}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Pending Verification Alert */}
      {stats.pendingShops > 0 && (
        <Card
          className="bg-orange-500/5 border-orange-500/20 cursor-pointer hover:border-orange-500/40 transition-colors"
          onClick={() => router.push("/admin/shops?status=pending")}
        >
          <CardContent className="p-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-orange-500/10 flex items-center justify-center shrink-0">
              <ShieldAlert className="h-5 w-5 text-orange-500" />
            </div>
            <div className="flex-1">
              <p className="text-sm font-semibold">
                {stats.pendingShops} shop verification {stats.pendingShops === 1 ? "request" : "requests"} awaiting review
              </p>
              <p className="text-[11px] text-muted-foreground">
                Inspect uploaded business licenses, tax certificates, and national IDs
              </p>
            </div>
            <Badge className="bg-orange-500 text-white">Review</Badge>
          </CardContent>
        </Card>
      )}

      {/* Analytics Period Switcher + Charts */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Revenue, Transactions &amp; Registration Trends</h2>
          <div className="flex gap-1 bg-muted p-1 rounded-lg">
            {(["daily", "weekly", "monthly", "yearly"] as Period[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium capitalize transition-colors ${
                  period === p ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card className="bg-card border-border">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-semibold">Platform Revenue ({period})</h3>
                <span className="text-[10px] text-muted-foreground">ZMW</span>
              </div>
              <TrendBarChart
                data={stats.trends.map((t) => ({ label: t.label, value: t.revenue, secondary: t.gmv }))}
                valuePrefix="K"
                primaryLabel="Revenue"
                secondaryLabel="GMV"
                barColor="bg-brand"
              />
            </CardContent>
          </Card>

          <Card className="bg-card border-border">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-semibold">Transaction Volume ({period})</h3>
                <span className="text-[10px] text-muted-foreground">Orders</span>
              </div>
              <TrendBarChart
                data={stats.trends.map((t) => ({ label: t.label, value: t.transactions }))}
                primaryLabel="Transactions"
                barColor="bg-emerald-500"
              />
            </CardContent>
          </Card>

          <Card className="bg-card border-border">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-semibold">New Registrations ({period})</h3>
                <span className="text-[10px] text-muted-foreground">Users &amp; Shops</span>
              </div>
              <TrendBarChart
                data={stats.trends.map((t) => ({ label: t.label, value: t.newUsers, secondary: t.newShops }))}
                primaryLabel="New Users"
                secondaryLabel="New Shops"
                barColor="bg-primary"
              />
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Top Performing Shops & Most Popular Products */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold">Top-Performing Shops</h3>
              <button
                onClick={() => router.push("/admin/revenue")}
                className="text-[11px] text-brand hover:underline flex items-center gap-0.5"
              >
                Revenue breakdown <ArrowRight className="h-3 w-3" />
              </button>
            </div>
            <div className="space-y-2">
              {stats.topShops.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4 text-center">No shop sales recorded yet</p>
              ) : (
                stats.topShops.map((shop) => (
                  <div key={shop.id} className="flex items-center justify-between py-1.5 border-b border-border/50 last:border-0">
                    <div className="min-w-0">
                      <p className="text-xs font-medium truncate">{shop.name}</p>
                      <p className="text-[10px] text-muted-foreground">
                        {shop.locationId || "No location"} · {shop.totalSales} sales · ★ {shop.rating.toFixed(1)}
                      </p>
                    </div>
                    <span className="text-xs font-bold text-brand shrink-0">
                      K{shop.totalRevenue.toLocaleString()}
                    </span>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold">Most Popular Products</h3>
              <span className="text-[10px] text-muted-foreground">By sales &amp; views</span>
            </div>
            <div className="space-y-2">
              {stats.popularProducts.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4 text-center">No products listed yet</p>
              ) : (
                stats.popularProducts.map((prod) => (
                  <div key={prod.id} className="flex items-center justify-between py-1.5 border-b border-border/50 last:border-0">
                    <div className="min-w-0">
                      <p className="text-xs font-medium truncate">{prod.name}</p>
                      <p className="text-[10px] text-muted-foreground truncate">
                        {prod.shopName} · {prod.category}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-semibold">K{prod.price.toLocaleString()}</p>
                      <p className="text-[10px] text-muted-foreground">
                        {prod.soldCount} sold · {prod.views} views
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Transactions, Recent Verifications & Platform Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold">Recent Transactions</h3>
              <button onClick={() => router.push("/admin/transactions")} className="text-[11px] text-brand hover:underline">
                View all
              </button>
            </div>
            <div className="space-y-2">
              {stats.recentTransactions.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4 text-center">No transactions yet</p>
              ) : (
                stats.recentTransactions.map((tx) => (
                  <div key={tx.id} className="flex items-center justify-between gap-2 py-1.5 border-b border-border/50 last:border-0">
                    <div className="min-w-0">
                      <p className="text-xs font-medium truncate">Customer: {tx.buyerName}</p>
                      <p className="text-[10px] text-muted-foreground truncate">Shop: {tx.shopName}</p>
                      <p className="text-[10px] text-muted-foreground">{tx.reference} · {formatTimeAgo(tx.createdAt)}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-semibold">K{tx.amount.toLocaleString()}</p>
                      <Badge variant="secondary" className="text-[9px] capitalize">{tx.status}</Badge>
                    </div>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold">Shop Verification Requests</h3>
              <button onClick={() => router.push("/admin/shops")} className="text-[11px] text-brand hover:underline">
                View all
              </button>
            </div>
            <div className="space-y-2">
              {stats.recentShops.map((s) => (
                <div key={s.id} className="flex items-center gap-2 py-1.5 border-b border-border/50 last:border-0">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium truncate">{s.name}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {s.locationId || "No location"} · {formatTimeAgo(s.createdAt)}
                    </p>
                  </div>
                  <Badge
                    variant="secondary"
                    className={`text-[9px] shrink-0 ${
                      s.status === "verified"
                        ? "bg-emerald-500/10 text-emerald-500"
                        : s.status === "rejected" || s.status === "suspended"
                        ? "bg-destructive/10 text-destructive"
                        : "bg-orange-500/10 text-orange-500"
                    }`}
                  >
                    {s.status === "verified" ? (
                      <><CheckCircle className="h-2.5 w-2.5 mr-0.5" /> Verified</>
                    ) : s.status === "rejected" ? (
                      <><XCircle className="h-2.5 w-2.5 mr-0.5" /> Rejected</>
                    ) : s.status === "suspended" ? (
                      "Suspended"
                    ) : (
                      <><Clock className="h-2.5 w-2.5 mr-0.5" /> Pending</>
                    )}
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold flex items-center gap-1.5">
                <ScrollText className="h-3.5 w-3.5 text-brand" />
                Recent Admin Activity
              </h3>
              <button onClick={() => router.push("/admin/logs")} className="text-[11px] text-brand hover:underline">
                Audit log
              </button>
            </div>
            <div className="space-y-2">
              {stats.recentActivities.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4 text-center">No logged admin actions yet</p>
              ) : (
                stats.recentActivities.map((act) => (
                  <div key={act.id} className="py-1.5 border-b border-border/50 last:border-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium truncate">{act.action}</span>
                      <span className="text-[10px] text-muted-foreground shrink-0">{formatTimeAgo(act.createdAt)}</span>
                    </div>
                    <p className="text-[10px] text-muted-foreground truncate">
                      {act.adminName} {act.targetLabel ? `→ ${act.targetLabel}` : ""}
                    </p>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

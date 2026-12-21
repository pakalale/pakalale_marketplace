"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Bell, CheckCircle2, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatTimeAgo } from "@/lib/formatTime";

interface AdminAlert {
  id: string;
  kind:
    | "shop_verification"
    | "new_shop"
    | "shop_info_requested"
    | "failed_tx"
    | "held_tx"
    | "suspended_user";
  title: string;
  message: string;
  href: string;
  severity: "warning" | "error" | "info";
  timestamp: string;
}

interface AlertSummary {
  count: number;
  pendingVerifications: number;
  infoRequestedCount: number;
  failedTransactions: number;
  heldTransactions: number;
  suspendedUsers: number;
  alerts: AdminAlert[];
}

type NotificationFilter =
  | "all"
  | "shop_reviews"
  | "shop_response"
  | "failed_payments"
  | "held_escrow"
  | "suspended_users";

function matchesFilter(alert: AdminAlert, filter: NotificationFilter) {
  switch (filter) {
    case "shop_reviews":
      return alert.kind === "shop_verification" || alert.kind === "new_shop";
    case "shop_response":
      return alert.kind === "shop_info_requested";
    case "failed_payments":
      return alert.kind === "failed_tx";
    case "held_escrow":
      return alert.kind === "held_tx";
    case "suspended_users":
      return alert.kind === "suspended_user";
    default:
      return true;
  }
}

export default function AdminNotificationsPage() {
  const router = useRouter();
  const [summary, setSummary] = useState<AlertSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [typeFilter, setTypeFilter] = useState<NotificationFilter>("all");

  const refresh = useCallback(() => setRefreshTick((tick) => tick + 1), []);

  useEffect(() => {
    let active = true;

    fetch("/api/admin/notifications")
      .then((response) => {
        if (!response.ok) throw new Error("Failed to load alerts");
        return response.json();
      })
      .then((data: AlertSummary) => {
        if (active) {
          setSummary(data);
          setError(false);
        }
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const interval = window.setInterval(refresh, 30_000);
    window.addEventListener("admin-alerts-refresh", refresh);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("admin-alerts-refresh", refresh);
    };
  }, [refresh, refreshTick]);

  const counts = [
    { filter: "shop_reviews" as const, label: "Shop reviews", value: summary?.pendingVerifications || 0 },
    { filter: "shop_response" as const, label: "Awaiting shop response", value: summary?.infoRequestedCount || 0 },
    { filter: "failed_payments" as const, label: "Failed payments", value: summary?.failedTransactions || 0 },
    { filter: "held_escrow" as const, label: "Escrow held", value: summary?.heldTransactions || 0 },
    { filter: "suspended_users" as const, label: "Suspended users", value: summary?.suspendedUsers || 0 },
  ];
  const filters = [
    { filter: "all" as const, label: "All", value: summary?.count || 0 },
    ...counts.map(({ filter, label, value }) => ({ filter, label, value })),
  ];
  const visibleAlerts = (summary?.alerts || []).filter((alert) =>
    matchesFilter(alert, typeFilter)
  );
  const selectedFilterCount =
    filters.find((filter) => filter.filter === typeFilter)?.value || 0;

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <Bell className="h-5 w-5 text-brand" />
            Notifications
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Open issues leave this list when resolved. Counts include all unresolved alerts; up to 50 recent alerts per type are shown.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={refresh}>
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {counts.map((item) => (
          <Card key={item.label}>
            <CardContent className="p-3">
              <p className="text-xs text-muted-foreground">{item.label}</p>
              <p className="text-lg font-bold">{item.value.toLocaleString()}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/20 bg-destructive/5 p-3">
          <p className="text-xs text-destructive">Could not refresh notifications. Showing the last loaded results.</p>
          <Button size="sm" variant="outline" onClick={refresh}>Try again</Button>
        </div>
      )}

      {summary && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter notifications by type">
            {filters.map((filter) => (
              <Button
                key={filter.filter}
                size="sm"
                variant={typeFilter === filter.filter ? "default" : "outline"}
                aria-pressed={typeFilter === filter.filter}
                onClick={() => setTypeFilter(filter.filter)}
              >
                {filter.label}
                <Badge
                  variant={typeFilter === filter.filter ? "secondary" : "outline"}
                  className="ml-1"
                >
                  {filter.value.toLocaleString()}
                </Badge>
              </Button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Showing {visibleAlerts.length.toLocaleString()} recent{" "}
            {typeFilter === "all" ? "alerts" : "alerts of this type"};{" "}
            {selectedFilterCount.toLocaleString()} unresolved in total.
          </p>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <RefreshCw className="h-6 w-6 animate-spin text-brand" />
        </div>
      ) : !summary ? (
        <div className="py-12 text-center text-sm text-muted-foreground">
          Notifications could not be loaded.
        </div>
      ) : visibleAlerts.length ? (
        <div className="space-y-2">
          {visibleAlerts.map((alert) => (
            <Card
              key={alert.id}
              className="cursor-pointer transition-colors hover:border-primary/40"
              onClick={() => router.push(alert.href)}
            >
              <CardContent className="flex items-start gap-3 p-3.5">
                <AlertTriangle
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    alert.severity === "error"
                      ? "text-destructive"
                      : alert.severity === "warning"
                        ? "text-orange-500"
                        : "text-brand"
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold">{alert.title}</h2>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {formatTimeAgo(alert.timestamp)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{alert.message}</p>
                </div>
                <Badge variant="outline" className="shrink-0 capitalize">{alert.severity}</Badge>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="space-y-2 py-12 text-center text-muted-foreground">
          <CheckCircle2 className="mx-auto h-9 w-9 opacity-40" />
          <p className="text-sm font-medium">
            {typeFilter === "all" ? "All clear" : "No recent alerts of this type"}
          </p>
          <p className="text-xs">
            {typeFilter === "all"
              ? "No unresolved admin notifications."
              : `${selectedFilterCount.toLocaleString()} unresolved total; no recent items are currently shown.`}
          </p>
        </div>
      )}
    </div>
  );
}

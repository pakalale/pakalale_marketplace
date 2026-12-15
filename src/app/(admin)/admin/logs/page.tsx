"use client";

import { useState, useEffect } from "react";
import toast from "react-hot-toast";
import { ScrollText, Search, Loader2, Download, ShieldCheck } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ADMIN_ROLE_LABELS } from "@/lib/adminPermissions";

interface LogEntry {
  id: string;
  adminName: string;
  adminEmail: string;
  adminRole: keyof typeof ADMIN_ROLE_LABELS;
  action: string;
  targetType: string;
  targetId: string;
  targetLabel: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export default function AdminLogsPage() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [targetType, setTargetType] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), limit: "30" });
    if (targetType !== "all") params.set("targetType", targetType);
    if (search) params.set("search", search);
    fetch(`/api/admin/logs?${params}`)
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setLogs(data.logs || []);
        setTotalPages(data.totalPages || 1);
      })
      .catch(() => {
        if (active) toast.error("Failed to fetch activity logs");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, targetType, search]);

  const exportCsv = () => {
    const params = new URLSearchParams({ format: "csv" });
    if (targetType !== "all") params.set("targetType", targetType);
    if (search) params.set("search", search);
    window.open(`/api/admin/logs?${params.toString()}`, "_blank");
  };

  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <ScrollText className="h-5 w-5 text-brand" />
            Administrative Activity Logs
          </h1>
          <p className="text-xs text-muted-foreground">
            Audit trail of administrative actions, responsible administrator, and exact timestamps
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={exportCsv}>
          <Download className="h-3.5 w-3.5 mr-1.5" />
          Export CSV
        </Button>
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-info/25 bg-info-soft px-3.5 py-2.5 text-xs">
        <ShieldCheck className="h-4 w-4 text-info shrink-0" />
        <span>
          Every administrative action is recorded permanently with the responsible admin and exact timestamp.
        </span>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {[
          { value: "all", label: "Everything" },
          { value: "shop", label: "Shops & Papers" },
          { value: "user", label: "Users & Roles" },
          { value: "order", label: "Transactions" },
          { value: "location", label: "Locations" },
          { value: "settings", label: "Settings" },
        ].map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => { setTargetType(tab.value); setPage(1); }}
            className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-medium transition-colors ${
              targetType === tab.value
                ? "bg-primary text-primary-foreground font-semibold"
                : "bg-muted text-muted-foreground hover:bg-muted/80"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by administrator, action, or target..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="pl-9"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
        </div>
      ) : logs.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <ScrollText className="h-10 w-10 mx-auto mb-3 opacity-40" />
          <p className="text-sm font-medium">No activity logs recorded yet</p>
        </div>
      ) : (
        <div className="space-y-2">
          {logs.map((log) => (
            <Card key={log.id}>
              <CardContent className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="secondary" className="text-[10px] font-mono">
                      {log.action}
                    </Badge>
                    <Badge variant="outline" className="text-[9px] capitalize">
                      {log.targetType}
                    </Badge>
                    {log.targetLabel && (
                      <span className="text-xs font-semibold truncate">{log.targetLabel}</span>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    By <span className="font-medium text-foreground">{log.adminName}</span> ({ADMIN_ROLE_LABELS[log.adminRole] || log.adminRole})
                    {log.details && Object.keys(log.details).length > 0
                      ? ` · ${JSON.stringify(log.details)}`
                      : ""}
                  </p>
                </div>
                <span className="text-[11px] text-muted-foreground shrink-0">
                  {new Date(log.createdAt).toLocaleString()}
                </span>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <span className="text-xs text-muted-foreground">Page {page} of {totalPages}</span>
          <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
            Next
          </Button>
        </div>
      )}
    </div>
  );
}

"use client";

import { Suspense, useState, useEffect, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import {
  Receipt,
  Search,
  Loader2,
  Download,
  CheckCircle,
  Clock,
  XCircle,
  RotateCcw,
  X,
  AlertTriangle,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { useAuthStore } from "@/store/authStore";
import { hasAdminPermission } from "@/lib/adminPermissions";
import { formatTimeAgo } from "@/lib/formatTime";
import OrderLifecycle from "@/components/orders/OrderLifecycle";

interface TransactionRow {
  id: string;
  reference: string;
  buyerId: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  shopId: string;
  shopName: string;
  shopLocation: string;
  items: Array<{ productId: string; productName: string; quantity: number; price: number }>;
  itemSummary: string;
  subtotal: number;
  deliveryFee: number;
  amount: number;
  commission: number;
  shopPayout: number;
  paymentMethod: string;
  status: "successful" | "pending" | "failed" | "refunded";
  pendingStage?: string;
  pendingParty?: "shop" | "customer" | "courier";
  pendingPartyName?: string;
  pendingReason?: string;
  failureParty?: "shop" | "customer" | "admin" | "payment" | "unknown";
  failurePartyName?: string;
  failureReason?: string;
  cancellationReason: string;
  cancelledAt?: string | null;
  orderStatus: string;
  escrowStatus: string;
  deliveryMethod: string;
  deliveryAddress: string;
  adminNotes: string;
  createdAt: string;
  transactionAt: string;
  settlementProof?: {
    orderStatus: string;
    deliveryMethod: string;
    customer: { name: string; email: string; phone: string };
    shop: { name: string; ownerId: string };
    proof: {
      collected: boolean;
      collectedAt: string | null;
      codeChecked?: boolean;
      codeAttempts?: number;
      handedOverById?: string | null;
      deliveryStage?: string;
      deliveredAt?: string | null;
      trackingUrl?: string | null;
      externalId?: string | null;
    };
    escrow: { status: string };
  } | null;
}

type TransactionParty = NonNullable<TransactionRow["pendingParty"] | TransactionRow["failureParty"]>;

function partyLabel(party?: TransactionParty) {
  switch (party) {
    case "shop":
      return "Shop owner";
    case "customer":
      return "Customer";
    case "courier":
      return "Courier";
    case "admin":
      return "Administrator";
    case "payment":
      return "Customer payment provider";
    default:
      return "Not recorded";
  }
}

function partyNameLabel(party?: TransactionParty) {
  switch (party) {
    case "shop":
      return "Shop name";
    case "customer":
      return "Customer name";
    case "courier":
      return "Courier/agent name";
    case "admin":
      return "Administrator";
    case "payment":
      return "Payment provider";
    default:
      return "Responsible account";
  }
}

function partyNameFallback(party?: TransactionParty) {
  if (party === "payment") return "Provider details were not recorded";
  if (party === "admin") return "Administrator identity was not recorded";
  if (party === "unknown") return "Responsible party was not recorded";
  return "Name unavailable";
}

interface Summary {
  totalValue: number;
  totalCount: number;
  successfulCount: number;
  pendingCount: number;
  failedCount: number;
  refundedCount: number;
  periods: {
    today: { count: number; amount: number };
    last7Days: { count: number; amount: number };
    thisMonth: { count: number; amount: number };
  };
}

function AdminTransactionsContent() {
  const { user } = useAuthStore();
  const searchParams = useSearchParams();
  const canWrite = hasAdminPermission(user?.adminRole, "transactions:write");
  const initialStatus = searchParams.get("status");
  const [transactions, setTransactions] = useState<TransactionRow[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(searchParams.get("search") || "");
  const [statusFilter, setStatusFilter] = useState(
    initialStatus === "successful" || initialStatus === "pending" || initialStatus === "failed" || initialStatus === "refunded"
      ? initialStatus
      : "all"
  );
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [selected, setSelected] = useState<TransactionRow | null>(null);
  const [note, setNote] = useState("");
  const [acting, setActing] = useState(false);
  const [overduePendingCount, setOverduePendingCount] = useState(0);
  const [reloadTick, setReloadTick] = useState(0);

  const buildParams = useCallback(() => {
    const params = new URLSearchParams({ page: String(page), limit: "20" });
    if (search) params.set("search", search);
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (paymentFilter !== "all") params.set("paymentMethod", paymentFilter);
    if (dateFrom) params.set("dateFrom", dateFrom);
    if (dateTo) params.set("dateTo", dateTo);
    return params;
  }, [page, search, statusFilter, paymentFilter, dateFrom, dateTo]);

  useEffect(() => {
    let active = true;
    fetch(`/api/admin/transactions?${buildParams()}`)
      .then((res) => {
        if (!res.ok) throw new Error("Failed to load");
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        const rows: TransactionRow[] = data.transactions || [];
        const now = Date.now();
        setTransactions(rows);
        setOverduePendingCount(
          rows.filter(
            (tx) =>
              tx.status === "pending" &&
              now - new Date(tx.transactionAt || tx.createdAt).getTime() > 3_600_000
          ).length
        );
        setSummary(data.summary || null);
        setTotalPages(data.totalPages || 1);
      })
      .catch(() => {
        if (active) toast.error("Failed to fetch transactions");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [buildParams, reloadTick]);

  const handleAction = async (orderId: string, action: "refund" | "release_escrow" | "add_note" | "approve_settlement") => {
    setActing(true);
    try {
      const res = await fetch("/api/admin/transactions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, action, note }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      toast.success("Transaction updated");
      window.dispatchEvent(new Event("admin-alerts-refresh"));
      setSelected(null);
      setNote("");
      setReloadTick((t) => t + 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update transaction");
    } finally {
      setActing(false);
    }
  };

  const exportCsv = () => {
    const params = buildParams();
    params.set("format", "csv");
    window.open(`/api/admin/transactions?${params.toString()}`, "_blank");
  };

  const statusBadge = (status: TransactionRow["status"]) => {
    switch (status) {
      case "successful":
        return "bg-emerald-500/10 text-emerald-600";
      case "pending":
        return "bg-orange-500/10 text-orange-600";
      case "failed":
        return "bg-destructive/10 text-destructive";
      case "refunded":
        return "bg-purple-500/10 text-purple-600";
    }
  };

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Receipt className="h-5 w-5 text-brand" />
            Transactions
          </h1>
          <p className="text-xs text-muted-foreground">
            Monitor, investigate, and manage platform payments, escrow holds, and refunds
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={exportCsv}>
          <Download className="h-3.5 w-3.5 mr-1.5" />
          Export CSV
        </Button>
      </div>

      {/* Summary KPIs */}
      {summary && (
        <>
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">
              Period totals include all statuses and are independent of the table filters.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { label: "Today", totals: summary.periods.today },
                { label: "Last 7 days", totals: summary.periods.last7Days },
                { label: "This month", totals: summary.periods.thisMonth },
              ].map(({ label, totals }) => (
                <Card key={label}>
                  <CardContent className="p-3">
                    <p className="text-xs text-muted-foreground">Transactions · {label}</p>
                    <p className="text-lg font-bold">{totals.count.toLocaleString()}</p>
                    <p className="text-xs text-muted-foreground">
                      Gross order value: K{totals.amount.toLocaleString()}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground">Total Value</p><p className="text-lg font-bold">K{summary.totalValue.toLocaleString()}</p></CardContent></Card>
            <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground flex items-center gap-1"><CheckCircle className="h-3 w-3 text-emerald-500" /> Successful</p><p className="text-lg font-bold text-emerald-600">{summary.successfulCount}</p></CardContent></Card>
            <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground flex items-center gap-1"><Clock className="h-3 w-3 text-orange-500" /> Pending</p><p className="text-lg font-bold text-orange-600">{summary.pendingCount}</p></CardContent></Card>
            <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground flex items-center gap-1"><XCircle className="h-3 w-3 text-destructive" /> Failed</p><p className="text-lg font-bold text-destructive">{summary.failedCount}</p></CardContent></Card>
            <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground flex items-center gap-1"><RotateCcw className="h-3 w-3 text-purple-500" /> Refunded</p><p className="text-lg font-bold text-purple-600">{summary.refundedCount}</p></CardContent></Card>
          </div>
        </>
      )}

      {overduePendingCount > 0 && statusFilter !== "pending" && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-xs">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-foreground">
                {overduePendingCount} pending {overduePendingCount === 1 ? "transaction has" : "transactions have"} waited over 1 hour
              </p>
              <p className="text-xs text-muted-foreground">
                Review stuck or unconfirmed orders to follow up with the shop or buyer.
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => { setStatusFilter("pending"); setPage(1); }}
            className="shrink-0"
          >
            View pending
          </Button>
        </div>
      )}

      {/* Search & Filters */}
      <Card>
        <CardContent className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search ID, reference, customer, or shop..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              className="pl-9"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="h-9 rounded-md border border-input bg-background px-3 text-xs"
          >
            <option value="all">All Statuses</option>
            <option value="successful">Successful</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
            <option value="refunded">Refunded</option>
          </select>
          <select
            value={paymentFilter}
            onChange={(e) => { setPaymentFilter(e.target.value); setPage(1); }}
            className="h-9 rounded-md border border-input bg-background px-3 text-xs"
          >
            <option value="all">All Payment Methods</option>
            <option value="airtel_money">Airtel Money</option>
            <option value="cash">Cash</option>
          </select>
          <div className="flex gap-1.5">
            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => { setDateFrom(e.target.value); setPage(1); }}
              className="text-xs"
              aria-label="From date"
            />
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => { setDateTo(e.target.value); setPage(1); }}
              className="text-xs"
              aria-label="To date"
            />
          </div>
        </CardContent>
      </Card>

      {/* Transactions List */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
        </div>
      ) : transactions.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <Receipt className="h-10 w-10 mx-auto mb-3 opacity-40" />
          <p className="text-sm font-medium">No transactions match the current filters</p>
        </div>
      ) : (
        <div className="space-y-2">
          {transactions.map((tx) => (
            <Card
              key={tx.id}
              className="cursor-pointer hover:border-primary/30 transition-colors"
              onClick={() => { setSelected(tx); setNote(tx.adminNotes || ""); }}
            >
              <CardContent className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-semibold">{tx.reference}</span>
                    <Badge variant="secondary" className={`text-xs capitalize ${statusBadge(tx.status)}`}>
                      {tx.status}
                    </Badge>
                    <Badge variant="outline" className="text-xs capitalize">
                      {tx.paymentMethod.replace("_", " ")}
                    </Badge>
                  </div>
                  <p className="text-xs font-medium truncate">
                    Customer: {tx.buyerName} · Shop: {tx.shopName}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {tx.itemSummary || "Order items"} · {formatTimeAgo(tx.transactionAt)}
                  </p>
                  {tx.orderStatus === "cancelled" && (
                    <div className="rounded-md border border-destructive/20 bg-destructive/5 p-2 text-xs">
                      <p className="font-semibold text-destructive">
                        Cancelled {tx.cancelledAt ? formatTimeAgo(tx.cancelledAt) : formatTimeAgo(tx.transactionAt)}
                      </p>
                      <p className="mt-0.5 text-muted-foreground">
                        Reason: {tx.cancellationReason || "No cancellation reason was recorded."}
                      </p>
                    </div>
                  )}
                  {tx.status === "pending" && (
                    <div className="rounded-md border border-orange-500/20 bg-orange-500/5 p-2 text-xs space-y-1">
                      <OrderLifecycle status={tx.orderStatus} deliveryMethod={tx.deliveryMethod} className="scale-90 origin-left" />
                      <p className="font-semibold text-orange-700 dark:text-orange-400">
                        Pending stage: {tx.pendingStage || "Awaiting update"}
                      </p>
                      <p className="mt-0.5">
                        Responsible role: <span className="font-semibold">{partyLabel(tx.pendingParty)}</span>
                      </p>
                      <p className="mt-0.5">
                        {partyNameLabel(tx.pendingParty)}: {tx.pendingPartyName || partyNameFallback(tx.pendingParty)}
                      </p>
                      <p className="mt-0.5 text-muted-foreground">
                        Reason: {tx.pendingReason || "No further detail is recorded."}
                      </p>
                    </div>
                  )}
                  {tx.status === "failed" && tx.orderStatus !== "cancelled" && (
                    <div className="rounded-md border border-destructive/20 bg-destructive/5 p-2 text-xs">
                      <p className="font-semibold text-destructive">
                        Failure responsibility: {partyLabel(tx.failureParty)}
                      </p>
                      <p className="mt-0.5">
                        {partyNameLabel(tx.failureParty)}: {tx.failurePartyName || partyNameFallback(tx.failureParty)}
                      </p>
                      <p className="mt-0.5 text-muted-foreground">
                        Reason: {tx.failureReason || "No failure reason was recorded."}
                      </p>
                    </div>
                  )}
                </div>
                <div className="sm:text-right shrink-0">
                  <p className="text-sm font-bold">K{tx.amount.toLocaleString()}</p>
                  <p className="text-xs text-muted-foreground">
                    Commission: K{tx.commission.toLocaleString()} · Escrow: {tx.escrowStatus}
                  </p>
                </div>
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

      {/* Detail & Investigation Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setSelected(null)}>
          <div className="bg-card rounded-t-xl sm:rounded-xl w-full sm:max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-base font-mono">{selected.reference}</h2>
                <p className="text-xs text-muted-foreground">ID: {selected.id}</p>
              </div>
              <button onClick={() => setSelected(null)} className="p-1 rounded hover:bg-muted">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-2.5 rounded-lg bg-muted/50">
                <p className="text-xs text-muted-foreground">Customer</p>
                <p className="font-semibold">{selected.buyerName}</p>
                <p className="text-xs text-muted-foreground truncate">{selected.buyerEmail}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-muted/50">
                <p className="text-xs text-muted-foreground">Shop</p>
                <p className="font-semibold">{selected.shopName}</p>
                <p className="text-xs text-muted-foreground">{selected.shopLocation || "No location"}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-muted/50">
                <p className="text-xs text-muted-foreground">Payment</p>
                <p className="font-semibold capitalize">{selected.paymentMethod.replace("_", " ")}</p>
                <p className="text-xs text-muted-foreground">Escrow: {selected.escrowStatus}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-muted/50">
                <p className="text-xs text-muted-foreground">Breakdown</p>
                <p className="font-semibold">Total: K{selected.amount.toLocaleString()}</p>
                <p className="text-xs text-muted-foreground">
                  Fee: K{selected.commission} · Payout: K{selected.shopPayout}
                </p>
              </div>
            </div>

            <div className="text-xs text-muted-foreground">
              <p>Created: {new Date(selected.createdAt).toLocaleString()}</p>
              <p>Transaction date: {new Date(selected.transactionAt).toLocaleString()}</p>
            </div>

            {selected.orderStatus === "cancelled" && (
              <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-xs">
                <p className="font-semibold text-destructive">
                  Cancelled {selected.cancelledAt ? new Date(selected.cancelledAt).toLocaleString() : new Date(selected.transactionAt).toLocaleString()}
                </p>
                <p className="mt-1 text-muted-foreground">
                  Reason: {selected.cancellationReason || "No cancellation reason was recorded."}
                </p>
              </div>
            )}

            {selected.status === "pending" && (
              <div className="rounded-lg border border-orange-500/20 bg-orange-500/5 p-3 text-xs space-y-2">
                <p className="font-semibold text-orange-700 dark:text-orange-400">Pending stage</p>
                <OrderLifecycle status={selected.orderStatus} deliveryMethod={selected.deliveryMethod} />
                <p className="mt-1">{selected.pendingStage || "Payment confirmation pending"}</p>
                <p className="mt-0.5 text-muted-foreground">
                  Responsible role: <span className="font-semibold text-foreground">{partyLabel(selected.pendingParty)}</span>
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  {partyNameLabel(selected.pendingParty)}:{" "}
                  <span className="font-semibold text-foreground">
                    {selected.pendingPartyName || partyNameFallback(selected.pendingParty)}
                  </span>
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  Reason: {selected.pendingReason || "No further detail is recorded."}
                </p>
              </div>
            )}

            {selected.status === "failed" && selected.orderStatus !== "cancelled" && (
              <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-xs">
                <p className="font-semibold text-destructive">
                  Failure responsibility: {partyLabel(selected.failureParty)}
                </p>
                <p className="mt-1 text-muted-foreground">
                  {partyNameLabel(selected.failureParty)}:{" "}
                  <span className="font-semibold text-foreground">
                    {selected.failurePartyName || partyNameFallback(selected.failureParty)}
                  </span>
                </p>
                <p className="mt-1 text-muted-foreground">
                  Reason: {selected.failureReason || "No failure reason was recorded."}
                </p>
              </div>
            )}

            {selected.settlementProof && (
              <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-2">
                <p className="font-semibold text-foreground">Settlement Proof</p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <p className="text-muted-foreground">Delivery method</p>
                    <p className="font-medium">{selected.settlementProof.proof.deliveryStage || selected.settlementProof.deliveryMethod}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Collected</p>
                    <p className="font-medium">{selected.settlementProof.proof.collected ? "Yes" : "No"}</p>
                  </div>
                  {selected.settlementProof.proof.collectedAt && (
                    <div>
                      <p className="text-muted-foreground">Collected at</p>
                      <p className="font-medium">{new Date(selected.settlementProof.proof.collectedAt).toLocaleString()}</p>
                    </div>
                  )}
                  {selected.settlementProof.proof.codeChecked && (
                    <div>
                      <p className="text-muted-foreground">Pickup code</p>
                      <p className="font-medium">Verified ({selected.settlementProof.proof.codeAttempts} attempt(s))</p>
                    </div>
                  )}
                  {selected.settlementProof.proof.trackingUrl && (
                    <div>
                      <p className="text-muted-foreground">Tracking</p>
                      <p className="font-medium truncate" title={selected.settlementProof.proof.trackingUrl}>
                        {selected.settlementProof.proof.trackingUrl}
                      </p>
                    </div>
                  )}
                  <div>
                    <p className="text-muted-foreground">Customer</p>
                    <p className="font-medium">{selected.settlementProof.customer.name}</p>
                    <p className="text-muted-foreground truncate">{selected.settlementProof.customer.email}</p>
                    <p className="text-muted-foreground truncate">{selected.settlementProof.customer.phone}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Shop</p>
                    <p className="font-medium">{selected.settlementProof.shop.name}</p>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-xs font-semibold">Line Items</p>
              <div className="rounded-lg border border-border divide-y divide-border">
                {selected.items.map((item, i) => (
                  <div key={i} className="px-3 py-2 flex items-center justify-between text-xs">
                    <span>{item.productName} × {item.quantity}</span>
                    <span className="font-medium">K{(item.price * item.quantity).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>

            {canWrite && (
              <div className="space-y-2.5 pt-2 border-t border-border">
                <Textarea
                  placeholder="Investigation note or refund reason..."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={2}
                  className="text-xs resize-none"
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={acting}
                    onClick={() => handleAction(selected.id, "add_note")}
                  >
                    Save Note
                  </Button>
                  {selected.status === "pending" && (
                    <Button
                      size="sm"
                      className="bg-emerald-600 text-white hover:bg-emerald-700"
                      disabled={acting}
                      onClick={() => handleAction(selected.id, "release_escrow")}
                    >
                      Mark Settled / Release Escrow
                    </Button>
                  )}
                  {selected.status === "successful" && (
                    <Button
                      size="sm"
                      className="bg-emerald-600 text-white hover:bg-emerald-700"
                      disabled={acting}
                      onClick={() => handleAction(selected.id, "approve_settlement")}
                    >
                      Approve Settlement
                    </Button>
                  )}
                  {selected.status !== "refunded" && (
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={acting}
                      onClick={() => handleAction(selected.id, "refund")}
                    >
                      Issue Refund &amp; Cancel
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminTransactionsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
        </div>
      }
    >
      <AdminTransactionsContent />
    </Suspense>
  );
}

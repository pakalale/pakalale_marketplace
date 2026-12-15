"use client";

import { Suspense, useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import {
  Store,
  Search,
  Loader2,
  CheckCircle,
  XCircle,
  Clock,
  Eye,
  FileText,
  ExternalLink,
  Download,
  Star,
  Package,
  MapPin,
  X,
  AlertTriangle,
  Ban,
  RotateCcw,
  History,
  ChevronRight,
  ShieldCheck,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import ImageWithFallback from "@/components/ImageWithFallback";
import { DEFAULT_SHOP_COVER } from "@/lib/placeholders";
import { useAuthStore } from "@/store/authStore";
import { hasAdminPermission } from "@/lib/adminPermissions";
import { formatTimeAgo } from "@/lib/formatTime";

interface VerificationHistoryEntry {
  action: string;
  note?: string;
  adminName?: string;
  timestamp: string;
}

interface ShopData {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
  contact?: { phone?: string; email?: string; whatsapp?: string };
  locationId: string;
  physicalAddress?: string;
  businessRegistrationNumber?: string;
  status: string;
  profileImage: string;
  coverImage: string;
  specialties: string[];
  rating: number;
  totalReviews: number;
  productCount: number;
  verificationDocuments?: {
    businessLicense?: string;
    taxCertificate?: string;
    nationalId?: string;
    other?: string[];
  };
  verificationNotes?: string;
  infoRequestMessage?: string;
  rejectedReason?: string;
  suspendedReason?: string;
  verifiedAt?: string;
  verificationHistory?: VerificationHistoryEntry[];
  createdAt: string;
}

interface Summary {
  totalShops: number;
  verifiedShops: number;
  pendingShops: number;
  rejectedShops: number;
  suspendedShops: number;
}

const REQUIRED_VERIFICATION_DOCS = ["businessLicense", "taxCertificate", "nationalId"];

function hasAllRequiredVerificationDocs(docs?: {
  businessLicense?: string;
  taxCertificate?: string;
  nationalId?: string;
  other?: string[];
}): boolean {
  return REQUIRED_VERIFICATION_DOCS.every((key) => {
    const value = docs?.[key as keyof typeof docs];
    return typeof value === "string" && value.trim().length > 0;
  });
}

function buildDocProxyUrl(shopId: string, rawUrl: string, download = false) {
  const params = new URLSearchParams({ shopId, url: rawUrl });
  if (download) params.set("download", "1");
  return `/api/shops/documents?${params.toString()}`;
}

function AdminShopsContent() {
  const { user } = useAuthStore();
  const searchParams = useSearchParams();
  const canWrite = hasAdminPermission(user?.adminRole, "shops:write");

  const [shops, setShops] = useState<ShopData[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>(
    searchParams.get("status") || "pending"
  );
  const [searchQuery, setSearchQuery] = useState(searchParams.get("search") || "");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [selectedShop, setSelectedShop] = useState<ShopData | null>(null);
  const [actionNote, setActionNote] = useState("");
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [docViewer, setDocViewer] = useState<{ label: string; url: string; rawUrl: string; shopId: string } | null>(null);
  const [reviewChecklist, setReviewChecklist] = useState<Record<string, boolean>>({});
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), limit: "20" });
    if (statusFilter) params.set("status", statusFilter);
    if (searchQuery) params.set("search", searchQuery);

    fetch(`/api/admin/shops?${params}`)
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setShops(data.shops || []);
        setSummary(data.summary || null);
        setTotalPages(data.totalPages || 1);
        setTotal(data.total || 0);
      })
      .catch(() => {
        if (active) toast.error("Failed to fetch shops");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [statusFilter, searchQuery, page, reloadTick]);

  const handleAction = async (
    shopId: string,
    action: "verify" | "reject" | "requestInfo" | "suspend" | "reinstate",
    reason?: string
  ) => {
    setActionLoading(shopId);
    try {
      const res = await fetch("/api/admin/shops", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shopId, action, reason, notes: reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update shop");
      toast.success("Shop verification status updated");
      window.dispatchEvent(new Event("admin-alerts-refresh"));
      setSelectedShop(null);
      setActionNote("");
      setReloadTick((t) => t + 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update shop");
    } finally {
      setActionLoading(null);
    }
  };

  const exportCsv = () => {
    const params = new URLSearchParams({ format: "csv" });
    if (statusFilter) params.set("status", statusFilter);
    if (searchQuery) params.set("search", searchQuery);
    window.open(`/api/admin/shops?${params.toString()}`, "_blank");
  };

  const statusConfig: Record<string, { label: string; color: string; icon: React.ElementType }> = {
    all: { label: "All", color: "text-foreground bg-muted", icon: Store },
    pending: { label: "Pending", color: "text-orange-500 bg-orange-500/10", icon: Clock },
    verified: { label: "Verified", color: "text-emerald-500 bg-emerald-500/10", icon: CheckCircle },
    rejected: { label: "Rejected", color: "text-destructive bg-destructive/10", icon: XCircle },
    suspended: { label: "Suspended", color: "text-red-600 bg-red-500/10", icon: Ban },
  };

  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Store className="h-5 w-5 text-brand" />
            Shop Verification
          </h1>
          <p className="text-xs text-muted-foreground">
            Review shop applications, inspect verification documents, and manage shop standing ({total} shown)
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={exportCsv}>
          <Download className="h-3.5 w-3.5 mr-1.5" />
          Export CSV
        </Button>
      </div>

      {/* KPI Summary */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <Card><CardContent className="p-3"><p className="text-[11px] text-muted-foreground">Registered</p><p className="text-lg font-bold">{summary.totalShops}</p></CardContent></Card>
          <Card><CardContent className="p-3"><p className="text-[11px] text-muted-foreground">Verified</p><p className="text-lg font-bold text-emerald-600">{summary.verifiedShops}</p></CardContent></Card>
          <Card><CardContent className="p-3"><p className="text-[11px] text-muted-foreground">Pending</p><p className="text-lg font-bold text-orange-600">{summary.pendingShops}</p></CardContent></Card>
          <Card><CardContent className="p-3"><p className="text-[11px] text-muted-foreground">Rejected</p><p className="text-lg font-bold text-destructive">{summary.rejectedShops}</p></CardContent></Card>
          <Card><CardContent className="p-3"><p className="text-[11px] text-muted-foreground">Suspended</p><p className="text-lg font-bold text-red-600">{summary.suspendedShops}</p></CardContent></Card>
        </div>
      )}

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
        <Input
          placeholder="Search by shop name, owner name, email, phone, or location..."
          value={searchQuery}
          onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }}
          className="pl-10"
        />
      </div>

      {/* Status Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(["pending", "verified", "rejected", "suspended", "all"] as const).map((status) => {
          const cfg = statusConfig[status];
          const Icon = cfg.icon;
          return (
            <button
              key={status}
              onClick={() => { setStatusFilter(status); setPage(1); }}
              className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-medium transition-colors flex items-center gap-1 ${
                statusFilter === status
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              <Icon className="h-3 w-3" />
              {cfg.label}
            </button>
          );
        })}
      </div>

      {/* Shop List */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
        </div>
      ) : shops.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <Store className="h-10 w-10 mx-auto mb-3 opacity-50" />
          <p className="text-sm font-medium">No shops found</p>
        </div>
      ) : (
        <div className="space-y-2">
          {shops.map((shop) => {
            const cfg = statusConfig[shop.status] || statusConfig.pending;
            const Icon = cfg.icon;
            const docCount = [
              shop.verificationDocuments?.businessLicense,
              shop.verificationDocuments?.taxCertificate,
              shop.verificationDocuments?.nationalId,
              ...(shop.verificationDocuments?.other || []),
            ].filter(Boolean).length;

            return (
              <Card
                key={shop.id}
                className="bg-card border-border hover:border-primary/30 transition-colors cursor-pointer"
                onClick={() => { setSelectedShop(shop); setActionNote(""); setReviewChecklist({}); }}
              >
                <CardContent className="p-3.5">
                  <div className="flex items-start gap-3">
                    <Avatar className="h-10 w-10 shrink-0">
                      <AvatarImage src={shop.profileImage} alt={shop.name} />
                      <AvatarFallback className="bg-primary/10 text-brand text-sm">
                        {shop.name?.charAt(0)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <h3 className="font-semibold text-sm truncate">{shop.name}</h3>
                        <Badge variant="secondary" className={`text-[9px] shrink-0 ${cfg.color}`}>
                          <Icon className="h-2.5 w-2.5 mr-0.5" />
                          {cfg.label}
                        </Badge>
                        {docCount > 0 && (
                          <Badge variant="outline" className="text-[9px]">
                            <FileText className="h-2.5 w-2.5 mr-0.5" />
                            {docCount} {docCount === 1 ? "doc" : "docs"}
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground mb-1">
                        Owner: {shop.ownerName} · {shop.ownerEmail} {shop.ownerPhone ? `· ${shop.ownerPhone}` : ""}
                      </p>
                      <div className="flex flex-wrap items-center gap-3 text-[10px] text-muted-foreground">
                        {(shop.physicalAddress || shop.locationId) && (
                          <span className="flex items-center gap-0.5">
                            <MapPin className="h-2.5 w-2.5" /> {shop.physicalAddress || shop.locationId}
                          </span>
                        )}
                        <span className="flex items-center gap-0.5">
                          <Package className="h-2.5 w-2.5" /> {shop.productCount} products
                        </span>
                        {shop.rating > 0 && (
                          <span className="flex items-center gap-0.5">
                            <Star className="h-2.5 w-2.5 text-yellow-400 fill-yellow-400" /> {shop.rating}
                          </span>
                        )}
                        <span>Submitted {formatTimeAgo(shop.createdAt)}</span>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Pagination */}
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

      {/* Shop Detail & Document Review Modal */}
      {selectedShop && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setSelectedShop(null)}>
          <div
            className="bg-card rounded-t-xl sm:rounded-xl w-full sm:max-w-xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-32 w-full overflow-hidden rounded-t-xl relative">
              <ImageWithFallback
                src={selectedShop.coverImage}
                fallbackSrc={DEFAULT_SHOP_COVER}
                alt={`${selectedShop.name} cover`}
                className="w-full h-full object-cover"
              />
              <button
                onClick={() => setSelectedShop(null)}
                className="absolute top-2 right-2 bg-black/60 rounded-full p-1.5 text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              {shops.length > 1 && (
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-border text-xs">
                  <span className="text-muted-foreground">
                    Queue item{" "}
                    <span className="font-semibold text-foreground tabular-nums">
                      {Math.max(1, shops.findIndex((s) => s.id === selectedShop.id) + 1)}
                    </span>{" "}
                    of <span className="tabular-nums">{shops.length}</span>
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2.5 text-[11px]"
                    onClick={() => {
                      const idx = shops.findIndex((s) => s.id === selectedShop.id);
                      const nextShop = shops[(idx + 1) % shops.length];
                      if (nextShop) {
                        setSelectedShop(nextShop);
                        setActionNote("");
                        setReviewChecklist({});
                      }
                    }}
                  >
                    Skip to next <ChevronRight className="h-3.5 w-3.5 ml-1" />
                  </Button>
                </div>
              )}

              {/* Shop Info */}
              <div className="flex items-center gap-3">
                <Avatar className="h-14 w-14">
                  <AvatarImage src={selectedShop.profileImage || DEFAULT_SHOP_COVER} alt={selectedShop.name} />
                  <AvatarFallback className="bg-primary/10 text-brand">{selectedShop.name?.charAt(0)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h2 className="font-bold truncate">{selectedShop.name}</h2>
                    <Badge variant="secondary" className="text-[10px] capitalize">{selectedShop.status}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">Owner: {selectedShop.ownerName}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {selectedShop.ownerEmail} {selectedShop.ownerPhone ? `· ${selectedShop.ownerPhone}` : ""}
                  </p>
                </div>
              </div>

              <p className="text-xs text-muted-foreground">{selectedShop.description}</p>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-2.5 rounded-lg bg-muted/50">
                  <p className="text-[10px] text-muted-foreground">Location &amp; Address</p>
                  <p className="font-medium">{selectedShop.physicalAddress || selectedShop.locationId || "Not specified"}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-muted/50">
                  <p className="text-[10px] text-muted-foreground">Business Reg. Number</p>
                  <p className="font-medium">{selectedShop.businessRegistrationNumber || "Not provided"}</p>
                </div>
              </div>

              {/* Verification Documents */}
              <div>
                <h3 className="text-sm font-semibold mb-2 flex items-center gap-1.5">
                  <FileText className="h-4 w-4 text-brand" />
                  Submitted Verification Documents
                </h3>
                <div className="mb-2 flex items-center gap-2 rounded-lg bg-info-soft px-3 py-2 text-[11px] text-foreground">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-info" />
                  <span>Viewing submitted registration and ID documents is recorded in the admin audit log.</span>
                </div>
                {selectedShop.verificationDocuments ? (
                  <div className="space-y-2">
                    {selectedShop.verificationDocuments.businessLicense && (
                      <DocLink
                        shopId={selectedShop.id}
                        label="Business License"
                        url={selectedShop.verificationDocuments.businessLicense}
                        onPreview={(label, url, rawUrl) => setDocViewer({ label, url, rawUrl, shopId: selectedShop.id })}
                      />
                    )}
                    {selectedShop.verificationDocuments.taxCertificate && (
                      <DocLink
                        shopId={selectedShop.id}
                        label="Tax Certificate"
                        url={selectedShop.verificationDocuments.taxCertificate}
                        onPreview={(label, url, rawUrl) => setDocViewer({ label, url, rawUrl, shopId: selectedShop.id })}
                      />
                    )}
                    {selectedShop.verificationDocuments.nationalId && (
                      <DocLink
                        shopId={selectedShop.id}
                        label="National ID / Passport"
                        url={selectedShop.verificationDocuments.nationalId}
                        onPreview={(label, url, rawUrl) => setDocViewer({ label, url, rawUrl, shopId: selectedShop.id })}
                      />
                    )}
                    {selectedShop.verificationDocuments.other?.map((doc, i) => (
                      <DocLink
                        key={i}
                        shopId={selectedShop.id}
                        label={`Supporting Document ${i + 1}`}
                        url={doc}
                        onPreview={(label, url, rawUrl) => setDocViewer({ label, url, rawUrl, shopId: selectedShop.id })}
                      />
                    ))}
                    {!selectedShop.verificationDocuments.businessLicense &&
                      !selectedShop.verificationDocuments.taxCertificate &&
                      !selectedShop.verificationDocuments.nationalId &&
                      (!selectedShop.verificationDocuments.other || selectedShop.verificationDocuments.other.length === 0) && (
                        <p className="text-xs text-muted-foreground">No documents uploaded yet</p>
                      )}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">No documents uploaded yet</p>
                )}
              </div>

              {selectedShop.infoRequestMessage && (
                <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg">
                  <p className="text-[10px] font-semibold text-amber-600 mb-1">Additional Info Requested</p>
                  <p className="text-xs">{selectedShop.infoRequestMessage}</p>
                </div>
              )}

              {selectedShop.rejectedReason && (
                <div className="p-3 bg-destructive/5 border border-destructive/20 rounded-lg">
                  <p className="text-[10px] font-medium text-destructive mb-1">Rejection Reason</p>
                  <p className="text-xs text-destructive">{selectedShop.rejectedReason}</p>
                </div>
              )}

              {selectedShop.suspendedReason && (
                <div className="p-3 bg-destructive/5 border border-destructive/20 rounded-lg">
                  <p className="text-[10px] font-medium text-destructive mb-1">Suspension Reason</p>
                  <p className="text-xs text-destructive">{selectedShop.suspendedReason}</p>
                </div>
              )}

              {/* Verification Review Checklist (inspired by Admin Verification Design) */}
              {canWrite && (selectedShop.status === "pending" || selectedShop.status === "rejected") && (
                <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2">
                  <p className="text-xs font-semibold">Check each one before approving</p>
                  <div className="space-y-1.5">
                    {[
                      { id: "owner", label: "Name on National ID matches the shop owner name" },
                      { id: "docs", label: "Business license, tax certificate & ID photos are clear and readable" },
                      { id: "location", label: "Physical shop address / market location matches details" },
                      { id: "contact", label: "Contact phone number and email are valid" },
                    ].map((item) => (
                      <label key={item.id} className="flex items-center gap-2 text-[11px] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(reviewChecklist[item.id])}
                          onChange={(e) =>
                            setReviewChecklist((prev) => ({ ...prev, [item.id]: e.target.checked }))
                          }
                          className="h-3.5 w-3.5 rounded border-border"
                        />
                        <span className={reviewChecklist[item.id] ? "text-foreground" : "text-muted-foreground"}>
                          {item.label}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Actions */}
              {canWrite && (
                <div className="space-y-3 pt-2 border-t border-border">
                  {!hasAllRequiredVerificationDocs(selectedShop.verificationDocuments) && (selectedShop.status === "pending" || selectedShop.status === "rejected") && (
                    <p className="text-[11px] text-amber-600">
                      Required documents before approval: {REQUIRED_VERIFICATION_DOCS.join(", ")}. The backend will also reject verification while any are missing.
                    </p>
                  )}
                  <Textarea
                    placeholder="Notes, rejection reason, suspension reason, or requested info message..."
                    value={actionNote}
                    onChange={(e) => setActionNote(e.target.value)}
                    rows={2}
                    className="resize-none text-xs"
                  />
                  <div className="flex flex-wrap gap-2">
                    {(selectedShop.status === "pending" || selectedShop.status === "rejected") && (
                      <Button
                        size="sm"
                        className="bg-emerald-600 text-white hover:bg-emerald-700"
                        onClick={() => handleAction(selectedShop.id, "verify", actionNote)}
                        disabled={actionLoading === selectedShop.id || !hasAllRequiredVerificationDocs(selectedShop.verificationDocuments)}
                      >
                        <CheckCircle className="h-3.5 w-3.5 mr-1" />
                        Approve &amp; Verify
                      </Button>
                    )}

                    {selectedShop.status === "pending" && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleAction(selectedShop.id, "requestInfo", actionNote)}
                          disabled={actionLoading === selectedShop.id || !actionNote.trim()}
                        >
                          <AlertTriangle className="h-3.5 w-3.5 mr-1 text-amber-500" />
                          Request Info
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => handleAction(selectedShop.id, "reject", actionNote)}
                          disabled={actionLoading === selectedShop.id || !actionNote.trim()}
                        >
                          <XCircle className="h-3.5 w-3.5 mr-1" />
                          Reject
                        </Button>
                      </>
                    )}

                    {selectedShop.status === "verified" && (
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => handleAction(selectedShop.id, "suspend", actionNote)}
                        disabled={actionLoading === selectedShop.id}
                      >
                        <Ban className="h-3.5 w-3.5 mr-1" />
                        Suspend Shop
                      </Button>
                    )}

                    {selectedShop.status === "suspended" && (
                      <Button
                        size="sm"
                        className="bg-emerald-600 text-white hover:bg-emerald-700"
                        onClick={() => handleAction(selectedShop.id, "reinstate", actionNote)}
                        disabled={actionLoading === selectedShop.id}
                      >
                        <RotateCcw className="h-3.5 w-3.5 mr-1" />
                        Reinstate Shop
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {/* Verification History */}
              {selectedShop.verificationHistory && selectedShop.verificationHistory.length > 0 && (
                <div className="pt-2 border-t border-border space-y-2">
                  <h4 className="text-xs font-semibold flex items-center gap-1.5">
                    <History className="h-3.5 w-3.5 text-brand" />
                    Verification Activity History
                  </h4>
                  <div className="space-y-1.5">
                    {[...selectedShop.verificationHistory].reverse().map((h, i) => (
                      <div key={i} className="text-[11px] p-2 rounded bg-muted/40 flex items-start justify-between gap-2">
                        <div>
                          <span className="font-semibold capitalize">{h.action.replace("_", " ")}</span>
                          {h.adminName && <span className="text-muted-foreground"> by {h.adminName}</span>}
                          {h.note && <p className="text-muted-foreground mt-0.5">{h.note}</p>}
                        </div>
                        <span className="text-[10px] text-muted-foreground shrink-0">
                          {formatTimeAgo(h.timestamp)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Authenticated Document Viewer Modal (Images & PDFs) */}
      {docViewer && (
        <div
          className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4"
          onClick={() => setDocViewer(null)}
        >
          <div
            className="bg-card border border-border rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <span className="text-sm font-semibold truncate">{docViewer.label}</span>
              <div className="flex items-center gap-3">
                <a
                  href={buildDocProxyUrl(docViewer.shopId, docViewer.rawUrl, true)}
                  className="text-xs text-brand hover:underline flex items-center gap-1"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </a>
                <a
                  href={docViewer.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Open in Tab
                </a>
                <button onClick={() => setDocViewer(null)} className="p-1 rounded hover:bg-muted">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-muted/20 overflow-auto p-2 flex items-center justify-center">
              <iframe
                src={docViewer.url}
                title={docViewer.label}
                className="w-full h-[76vh] rounded border-0 bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DocLink({
  shopId,
  label,
  url,
  onPreview,
}: {
  shopId: string;
  label: string;
  url: string;
  onPreview: (label: string, proxyUrl: string, rawUrl: string) => void;
}) {
  const proxyUrl = buildDocProxyUrl(shopId, url);
  const downloadUrl = buildDocProxyUrl(shopId, url, true);
  return (
    <div className="flex items-center gap-2 p-2.5 bg-muted/50 rounded-lg">
      <FileText className="h-4 w-4 text-brand shrink-0" />
      <span className="text-xs font-medium flex-1 truncate">{label}</span>
      <button
        type="button"
        onClick={() => onPreview(label, proxyUrl, url)}
        className="text-[11px] text-brand hover:underline flex items-center gap-1 px-1.5 py-1 rounded hover:bg-muted"
      >
        <Eye className="h-3.5 w-3.5" /> View
      </button>
      <a
        href={proxyUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="text-[11px] text-muted-foreground hover:text-foreground flex items-center gap-1 px-1.5 py-1 rounded hover:bg-muted"
      >
        <ExternalLink className="h-3.5 w-3.5" /> Open
      </a>
      <a
        href={downloadUrl}
        className="text-[11px] text-muted-foreground hover:text-foreground flex items-center gap-1 px-1.5 py-1 rounded hover:bg-muted"
      >
        <Download className="h-3.5 w-3.5" />
      </a>
    </div>
  );
}

export default function AdminShopsPage() {
  return (
    <Suspense>
      <AdminShopsContent />
    </Suspense>
  );
}

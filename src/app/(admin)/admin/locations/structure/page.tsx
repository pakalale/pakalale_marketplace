"use client";

import { useState, useEffect } from "react";
import toast from "react-hot-toast";
import {
  MapPin,
  Search,
  Loader2,
  Plus,
  Download,
  Store,
  Users,
  Package,
  Eye,
  ShoppingCart,
  Heart,
  TrendingUp,
  Edit3,
  Power,
  X,
  Compass,
  Navigation,
  Globe,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { ZambiaLocationMap, TrendBarChart } from "@/components/admin/AdminCharts";
import { useAuthStore } from "@/store/authStore";
import { hasAdminPermission } from "@/lib/adminPermissions";

interface LocationRow {
  id: string;
  name: string;
  slug: string;
  description: string;
  locationType: string;
  parentLocationId: string | null;
  hierarchy: {
    country?: string;
    province?: string;
    cluster?: string;
    location?: string;
  };
  status: "active" | "coming_soon" | "inactive";
  launchedAt?: string;
  boundaries: { radiusKm?: number; boundsLabel?: string };
  specialties: string[];
  hours: string;
  contact: string;
  coordinates: { lat: number; lng: number };
  registeredUsers: number;
  activeUsers: number;
  shopCount: number;
  productCount: number;
  transactionCount: number;
  completedTransactions: number;
  revenue: number;
  analytics: {
    totalVisits: number;
    uniqueVisitors: number;
    returningVisitors: number;
    physicalVisits: number;
    remoteVisits: number;
    productViews: number;
    shopViews: number;
    searches: number;
    favoritesAdded: number;
    cartsAdded: number;
    transactionsInitiated: number;
    transactionsCompleted: number;
  };
  topShops: Array<{ id: string; name: string; status: string; views: number; sales: number; revenue: number }>;
  topProducts: Array<{ id: string; name: string; category: string; price: number; views: number; soldCount: number }>;
}

interface LocationDetailAnalytics {
  byDay: Array<{ day: string; count: number }>;
  byHour: Array<{ hour: number; count: number }>;
  dailyTrend: Array<{ date: string; physical: number; remote: number; engagements: number }>;
  topSearches: Array<{ query: string; count: number }>;
  topCategories: Array<{ category: string; count: number }>;
}

interface Summary {
  totalLocations: number;
  activeLocations: number;
  comingSoonLocations: number;
  inactiveLocations: number;
  totalProvinces: number;
  totalClusters: number;
  totalPhysicalVisits: number;
  totalRemoteVisits: number;
}

const DEFAULT_FORM = {
  name: "",
  slug: "",
  nodeType: "province",
  provinceId: "",
  clusterId: "",
  status: "active",
  description: "",
  radiusKm: "3.5",
  boundsLabel: "",
  lat: "-15.4167",
  lng: "28.2833",
  hours: "6:00 AM - 10:00 PM",
  contact: "",
  specialties: "Retail, Services, Food",
};

export default function AdminLocationsPage() {
  const { user } = useAuthStore();
  const canWrite = hasAdminPermission(user?.adminRole, "locations:write");

  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");


  const [selectedSlug, setSelectedSlug] = useState<string>("town-center");
  const [detailLoc, setDetailLoc] = useState<LocationRow | null>(null);
  const [detailAnalytics, setDetailAnalytics] = useState<LocationDetailAnalytics | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [saving, setSaving] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (statusFilter !== "all") params.set("status", statusFilter);
    fetch(`/api/admin/locations?${params}`)
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setLocations(data.locations || []);
        setSummary(data.summary || null);
      })
      .catch(() => {
        if (active) toast.error("Failed to fetch locations");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [search, statusFilter, reloadTick]);

  useEffect(() => {
    if (!selectedSlug) return;
    let active = true;
    fetch(`/api/admin/locations?slug=${encodeURIComponent(selectedSlug)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setDetailLoc(data.location || null);
        setDetailAnalytics(data.detail || null);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setDetailLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedSlug, reloadTick]);

  const openCreateModal = (nodeType: string = "province", parentId?: string) => {
    setEditingId(null);
    const parent = parentId ? locations.find((location) => location.id === parentId) : undefined;
    setForm({
      ...DEFAULT_FORM,
      nodeType,
      provinceId: nodeType === "cluster" ? parentId || "" : nodeType === "location" ? parent?.parentLocationId || "" : "",
      clusterId: nodeType === "location" ? parentId || "" : "",
    });
    setModalOpen(true);
  };

  const openEditModal = (loc: LocationRow) => {
    setEditingId(loc.id);
    const parent = loc.parentLocationId ? locations.find((location) => location.id === loc.parentLocationId) : undefined;
    setForm({
      name: loc.name,
      slug: loc.slug,
      nodeType: loc.locationType === "province" ? "province" : loc.locationType === "cluster" ? "cluster" : "location",
      provinceId: loc.locationType === "cluster" ? loc.parentLocationId || "" : loc.locationType === "area" ? parent?.parentLocationId || "" : "",
      clusterId: loc.locationType === "area" ? loc.parentLocationId || "" : "",
      status: loc.status || "active",
      description: loc.description || "",
      radiusKm: String(loc.boundaries?.radiusKm || 3.5),
      boundsLabel: loc.boundaries?.boundsLabel || "",
      lat: String(loc.coordinates?.lat ?? -12.8056),
      lng: String(loc.coordinates?.lng ?? 28.2397),
      hours: loc.hours || "",
      contact: loc.contact || "",
      specialties: (loc.specialties || []).join(", "),
    });
    setModalOpen(true);
  };

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const parentId = form.nodeType === "cluster"
        ? form.provinceId
        : form.nodeType === "location"
          ? form.clusterId
          : null;
      const payload = {
        ...(editingId ? { locationId: editingId } : {}),
        name: form.name,
        slug: form.slug,
        nodeType: form.nodeType,
        parentId,
        status: form.status,
        description: form.description,
        radiusKm: Number(form.radiusKm) || 3.5,
        boundsLabel: form.boundsLabel,
        ...(form.nodeType === "location" ? {
          coordinates: {
            lat: Number(form.lat),
            lng: Number(form.lng),
          },
        } : {}),
        hours: form.hours,
        contact: form.contact,
        specialties: form.specialties
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      };

      const res = await fetch("/api/admin/locations", {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save location");
      toast.success(editingId ? "Hierarchy entry updated" : "Hierarchy entry created");
      setModalOpen(false);
      setReloadTick((t) => t + 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save location");
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (loc: LocationRow) => {
    const nextStatus = loc.status === "active" ? "inactive" : "active";
    try {
      const res = await fetch("/api/admin/locations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locationId: loc.id, status: nextStatus }),
      });
      if (!res.ok) throw new Error("Update failed");
      toast.success(`${loc.name} is now ${nextStatus}`);
      setReloadTick((t) => t + 1);
    } catch {
      toast.error("Could not update location status");
    }
  };

  const exportCsv = () => {
    const params = new URLSearchParams({ format: "csv" });
    if (search) params.set("search", search);
    if (statusFilter !== "all") params.set("status", statusFilter);
    window.open(`/api/admin/locations?${params.toString()}`, "_blank");
  };

  const statusBadge = (status: string) => {
    if (status === "active") return "bg-emerald-500/10 text-emerald-600";
    if (status === "coming_soon") return "bg-amber-500/10 text-amber-600";
    return "bg-muted text-muted-foreground";
  };

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <MapPin className="h-5 w-5 text-brand" />
            Locations &amp; Market Launches
          </h1>
          <p className="text-xs text-muted-foreground">
            Launch new operating markets starting with Lusaka and monitor privacy-conscious user activity
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canWrite && (
            <Button size="sm" onClick={() => openCreateModal("province")}>
              <Plus className="h-3.5 w-3.5 mr-1.5" />
              Add Province
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={exportCsv}>
            <Download className="h-3.5 w-3.5 mr-1.5" />
            Export Report
          </Button>
        </div>
      </div>

      {/* Summary KPIs */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <Card><CardContent className="p-3"><p className="text-[10px] text-muted-foreground">Total Locations</p><p className="text-lg font-bold">{summary.totalLocations}</p></CardContent></Card>
          <Card><CardContent className="p-3"><p className="text-[10px] text-muted-foreground">Active Markets</p><p className="text-lg font-bold text-emerald-600">{summary.activeLocations}</p></CardContent></Card>
          <Card><CardContent className="p-3"><p className="text-[10px] text-muted-foreground">Coming Soon</p><p className="text-lg font-bold text-amber-600">{summary.comingSoonLocations}</p></CardContent></Card>
          <Card><CardContent className="p-3"><p className="text-[10px] text-muted-foreground">Provinces / Clusters</p><p className="text-lg font-bold">{summary.totalProvinces} / {summary.totalClusters}</p></CardContent></Card>
          <Card><CardContent className="p-3"><p className="text-[10px] text-muted-foreground flex items-center gap-1"><Navigation className="h-3 w-3 text-emerald-500" /> Permitted Physical</p><p className="text-lg font-bold text-emerald-600">{summary.totalPhysicalVisits}</p></CardContent></Card>
          <Card><CardContent className="p-3"><p className="text-[10px] text-muted-foreground flex items-center gap-1"><Globe className="h-3 w-3 text-brand" /> Remote Browsing</p><p className="text-lg font-bold text-brand">{summary.totalRemoteVisits}</p></CardContent></Card>
        </div>
      )}

      {/* Interactive Geographical Map + Selected Location Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Card className="lg:col-span-2">
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold flex items-center gap-1.5">
                <Compass className="h-4 w-4 text-brand" />
                Geographical Distribution
              </h2>
              <span className="text-[10px] text-muted-foreground">Click a pin to inspect</span>
            </div>
            <ZambiaLocationMap
              locations={locations.filter((location) => location.locationType === "area").map((l) => ({
                id: l.id,
                name: l.name,
                slug: l.slug,
                status: l.status,
                shopCount: l.shopCount,
                activeUsers: l.activeUsers,
                physicalVisits: l.analytics.physicalVisits,
                remoteVisits: l.analytics.remoteVisits,
                coordinates: l.coordinates,
              }))}
              selectedSlug={selectedSlug}
              onSelect={(slug) => setSelectedSlug(slug)}
            />
          </CardContent>
        </Card>

        {/* Focused Location Analytics & User Activity Monitoring */}
        <Card className="lg:col-span-3">
          <CardContent className="p-4 space-y-4">
            {detailLoading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="h-6 w-6 animate-spin text-brand" />
              </div>
            ) : !detailLoc ? (
              <div className="py-16 text-center text-xs text-muted-foreground">
                Select a location to view activity and engagement analytics
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-base font-bold">{detailLoc.name}</h2>
                      <Badge variant="secondary" className={`text-[10px] capitalize ${statusBadge(detailLoc.status)}`}>
                        {detailLoc.status.replace("_", " ")}
                      </Badge>

                    </div>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {[detailLoc.hierarchy?.country, detailLoc.hierarchy?.province, detailLoc.hierarchy?.cluster, detailLoc.hierarchy?.location]
                        .filter(Boolean)
                        .join(" → ") || "Location hierarchy not configured"}
                      {detailLoc.boundaries?.radiusKm ? ` · ${detailLoc.boundaries.radiusKm} km radius` : ""}
                    </p>
                  </div>
                  {canWrite && (
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => openEditModal(detailLoc)}>
                        <Edit3 className="h-3 w-3 mr-1" /> Edit
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => toggleStatus(detailLoc)}>
                        <Power className="h-3 w-3 mr-1" />
                        {detailLoc.status === "active" ? "Deactivate" : "Activate"}
                      </Button>
                    </div>
                  )}
                </div>

                {/* Privacy-conscious presence split */}
                <div className="p-3 rounded-lg bg-primary/5 border border-primary/20 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-brand">Privacy-Conscious Visit Signals</span>
                    <span className="text-[10px] text-muted-foreground">
                      Physical visits require explicit location permission inside boundary
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs pt-1">
                    <div><p className="text-[10px] text-muted-foreground">Physical (Permitted)</p><p className="font-bold text-emerald-600">{detailLoc.analytics.physicalVisits}</p></div>
                    <div><p className="text-[10px] text-muted-foreground">Remote Browsing</p><p className="font-bold text-brand">{detailLoc.analytics.remoteVisits}</p></div>
                    <div><p className="text-[10px] text-muted-foreground">Unique Visitors</p><p className="font-bold">{detailLoc.analytics.uniqueVisitors}</p></div>
                    <div><p className="text-[10px] text-muted-foreground">Returning Visitors</p><p className="font-bold">{detailLoc.analytics.returningVisitors}</p></div>
                  </div>
                </div>

                {/* Engagement & Funnel Metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="p-2 rounded bg-muted/50"><p className="text-[10px] text-muted-foreground flex items-center gap-1"><Eye className="h-3 w-3" /> Product Views</p><p className="font-bold">{detailLoc.analytics.productViews}</p></div>
                  <div className="p-2 rounded bg-muted/50"><p className="text-[10px] text-muted-foreground flex items-center gap-1"><Store className="h-3 w-3" /> Shop Views</p><p className="font-bold">{detailLoc.analytics.shopViews}</p></div>
                  <div className="p-2 rounded bg-muted/50"><p className="text-[10px] text-muted-foreground flex items-center gap-1"><Heart className="h-3 w-3" /> Favourites / Cart</p><p className="font-bold">{detailLoc.analytics.favoritesAdded} / {detailLoc.analytics.cartsAdded}</p></div>
                  <div className="p-2 rounded bg-muted/50"><p className="text-[10px] text-muted-foreground flex items-center gap-1"><ShoppingCart className="h-3 w-3" /> Orders Completed</p><p className="font-bold">{detailLoc.analytics.transactionsCompleted}</p></div>
                </div>

                {detailAnalytics && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-3 rounded-lg border border-border">
                      <p className="text-xs font-semibold mb-1">14-Day Engagement Trend</p>
                      <TrendBarChart
                        data={detailAnalytics.dailyTrend.map((d) => ({
                          label: d.date,
                          value: d.engagements,
                          secondary: d.physical + d.remote,
                        }))}
                        primaryLabel="Events"
                        secondaryLabel="Visits"
                        heightClass="h-28"
                      />
                    </div>
                    <div className="p-3 rounded-lg border border-border">
                      <p className="text-xs font-semibold mb-1">Most Active Days of Week</p>
                      <TrendBarChart
                        data={detailAnalytics.byDay.map((d) => ({ label: d.day, value: d.count }))}
                        primaryLabel="Activity"
                        barColor="bg-emerald-500"
                        heightClass="h-28"
                      />
                    </div>
                  </div>
                )}

                {/* Top Shops, Top Products & Searches */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-2.5 rounded-lg bg-muted/30 space-y-1">
                    <p className="font-semibold text-[11px]">Most Visited Shops</p>
                    {detailLoc.topShops.length === 0 ? (
                      <p className="text-[10px] text-muted-foreground">No shops in this location yet</p>
                    ) : (
                      detailLoc.topShops.map((s) => (
                        <div key={s.id} className="flex justify-between text-[11px]">
                          <span className="truncate">{s.name}</span>
                          <span className="text-muted-foreground shrink-0">{s.views} views</span>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="p-2.5 rounded-lg bg-muted/30 space-y-1">
                    <p className="font-semibold text-[11px]">Most Viewed Products</p>
                    {detailLoc.topProducts.length === 0 ? (
                      <p className="text-[10px] text-muted-foreground">No products listed yet</p>
                    ) : (
                      detailLoc.topProducts.map((p) => (
                        <div key={p.id} className="flex justify-between text-[11px]">
                          <span className="truncate">{p.name}</span>
                          <span className="text-muted-foreground shrink-0">{p.views} views</span>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="p-2.5 rounded-lg bg-muted/30 space-y-1">
                    <p className="font-semibold text-[11px]">Searches &amp; Interests</p>
                    {!detailAnalytics?.topSearches.length ? (
                      <p className="text-[10px] text-muted-foreground">No location searches yet</p>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {detailAnalytics?.topSearches.map((s) => (
                          <Badge key={s.query} variant="secondary" className="text-[9px]">
                            {s.query} ({s.count})
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search locations by name, province, or cluster..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-3 text-xs"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="coming_soon">Coming Soon</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      {/* All Launched Locations List */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
        </div>
      ) : (
        <div className="space-y-4">
          {locations.filter((location) => location.locationType === "province").map((province) => {
            const clusters = locations.filter((location) => location.locationType === "cluster" && location.parentLocationId === province.id);
            return (
            <div key={province.id} className="space-y-2">
              <div className="flex items-center justify-between border-b border-border pb-1">
                <h3 className="text-sm font-bold text-foreground">{province.name} Province</h3>
                {canWrite && (
                  <div className="flex gap-1">
                    <Button size="sm" variant="outline" onClick={() => openCreateModal("cluster", province.id)}>
                      <Plus className="h-3 w-3 mr-1" /> Cluster
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => openEditModal(province)}>
                      <Edit3 className="h-3 w-3 mr-1" /> Edit
                    </Button>
                  </div>
                )}
              </div>
              {clusters.map((cluster) => {
                const marketLocations = locations.filter((location) => location.locationType === "area" && location.parentLocationId === cluster.id);
                return (
                <div key={cluster.id} className="ml-4 space-y-2 border-l border-border pl-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-muted-foreground">{cluster.name} Cluster</h4>
                    {canWrite && (
                      <div className="flex gap-1">
                        <Button size="sm" variant="outline" onClick={() => openCreateModal("location", cluster.id)}>
                          <Plus className="h-3 w-3 mr-1" /> Location
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => openEditModal(cluster)}>
                          <Edit3 className="h-3 w-3 mr-1" /> Edit
                        </Button>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {marketLocations.map((loc) => (
                      <Card
                        key={loc.id}
                        className={`cursor-pointer transition-colors ${
                          selectedSlug === loc.slug ? "border-brand ring-1 ring-brand/30" : "hover:border-primary/30"
                        }`}
                        onClick={() => setSelectedSlug(loc.slug)}
                      >
                        <CardContent className="p-4 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-semibold text-sm">{loc.name}</h3>
                                <Badge variant="secondary" className={`text-[9px] capitalize ${statusBadge(loc.status)}`}>
                                  {loc.status.replace("_", " ")}
                                </Badge>

                              </div>
                              <p className="text-[10px] text-muted-foreground mt-0.5">
                                {[loc.hierarchy?.province || province.name,
                                  loc.hierarchy?.cluster || cluster.name,
                                  loc.name]
                                  .filter(Boolean)
                                  .join(" → ") || loc.slug}
                              </p>
                            </div>
                            <span className="text-xs font-bold text-brand shrink-0">K{loc.revenue.toLocaleString()}</span>
                          </div>

                          <p className="text-xs text-muted-foreground line-clamp-2">{loc.description}</p>

                          <div className="grid grid-cols-4 gap-2 pt-1 text-[10px] text-muted-foreground">
                            <span className="flex items-center gap-1"><Users className="h-3 w-3" /> {loc.registeredUsers} users</span>
                            <span className="flex items-center gap-1"><Store className="h-3 w-3" /> {loc.shopCount} shops</span>
                            <span className="flex items-center gap-1"><Package className="h-3 w-3" /> {loc.productCount} items</span>
                            <span className="flex items-center gap-1"><TrendingUp className="h-3 w-3" /> {loc.analytics.totalVisits} visits</span>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>
                );
              })}
            </div>
            );
          })}
        </div>
      )}

      {/* Launch / Edit Location Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setModalOpen(false)}>
          <div
            className="bg-card rounded-t-xl sm:rounded-xl w-full sm:max-w-lg max-h-[92vh] overflow-y-auto p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base">
                {editingId ? "Edit Hierarchy Entry" : "Add to Marketplace Hierarchy"}
              </h2>
              <button onClick={() => setModalOpen(false)} className="p-1 rounded hover:bg-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveLocation} className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-xs">{form.nodeType === "province" ? "Province Name" : form.nodeType === "cluster" ? "Cluster Name" : "Location Name"}</Label>
                  <Input
                    required
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder={form.nodeType === "province" ? "e.g. Lusaka" : form.nodeType === "cluster" ? "e.g. CBD" : "e.g. Kamwala"}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Slug</Label>
                  <Input
                    disabled={Boolean(editingId)}
                    value={form.slug}
                    onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
                    placeholder="Generated from name if left blank"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Hierarchy Level</Label>
                  <select
                    value={form.nodeType}
                    disabled={Boolean(editingId)}
                    onChange={(e) => setForm((p) => ({ ...p, nodeType: e.target.value, provinceId: "", clusterId: "" }))}
                    className="w-full h-9 rounded-md border border-input bg-background px-2 text-xs"
                  >
                    <option value="province">Province</option>
                    <option value="cluster">Cluster</option>
                    <option value="location">Market location</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Status</Label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                    className="w-full h-9 rounded-md border border-input bg-background px-2 text-xs"
                  >
                    <option value="active">Active</option>
                    <option value="coming_soon">Coming Soon</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>

              {form.nodeType !== "province" && (
                <div className="space-y-1">
                  <Label className="text-xs">{form.nodeType === "cluster" ? "Province" : "Cluster"}</Label>
                  <select
                    required
                    value={form.nodeType === "cluster" ? form.provinceId : form.clusterId}
                    onChange={(e) => {
                      const parentId = e.target.value;
                      setForm((current) => form.nodeType === "cluster"
                        ? { ...current, provinceId: parentId }
                        : { ...current, clusterId: parentId, provinceId: locations.find((location) => location.id === parentId)?.parentLocationId || "" });
                    }}
                    className="w-full h-9 rounded-md border border-input bg-background px-2 text-xs"
                  >
                    <option value="">Select {form.nodeType === "cluster" ? "province" : "cluster"}</option>
                    {(form.nodeType === "cluster"
                      ? locations.filter((location) => location.locationType === "province")
                      : locations.filter((location) => location.locationType === "cluster" && location.parentLocationId === form.provinceId)
                    ).map((parent) => (
                      <option key={parent.id} value={parent.id}>{parent.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {form.nodeType === "location" && (
                <>
                  <div className="space-y-1">
                    <Label className="text-xs">Description</Label>
                    <Textarea
                      required
                      rows={2}
                      value={form.description}
                      onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1"><Label className="text-[11px]">Latitude</Label><Input value={form.lat} onChange={(e) => setForm((p) => ({ ...p, lat: e.target.value }))} /></div>
                    <div className="space-y-1"><Label className="text-[11px]">Longitude</Label><Input value={form.lng} onChange={(e) => setForm((p) => ({ ...p, lng: e.target.value }))} /></div>
                    <div className="space-y-1"><Label className="text-[11px]">Boundary (km)</Label><Input value={form.radiusKm} onChange={(e) => setForm((p) => ({ ...p, radiusKm: e.target.value }))} /></div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Boundary Description</Label>
                    <Input value={form.boundsLabel} onChange={(e) => setForm((p) => ({ ...p, boundsLabel: e.target.value }))} placeholder="e.g. CBD Central Business District" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Specialties (comma-separated)</Label>
                    <Input value={form.specialties} onChange={(e) => setForm((p) => ({ ...p, specialties: e.target.value }))} />
                  </div>
                </>
              )}

              <Button type="submit" className="w-full" disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : null}
                {editingId ? "Save Changes" : form.nodeType === "province" ? "Create Province" : form.nodeType === "cluster" ? "Create Cluster" : "Create Location"}
              </Button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

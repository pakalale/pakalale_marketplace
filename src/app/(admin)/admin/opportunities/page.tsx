"use client";

import { useEffect, useState, useCallback } from "react";
import { Activity, Loader2, Users, Eye, ShoppingBag, Heart, ShoppingCart, CreditCard, HelpCircle, Store, Trophy, Clock } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface AdminOpportunitySummary {
  activeShops: number;
  noticePeriodShops: number;
  subscriptionSuspendedShops: number;
  renewedShops: number;
  totalShopImpressions: number;
  uniqueShopProfileVisitors: number;
  missedProfileVisits: number;
  totalProductImpressions: number;
  uniqueProductViewers: number;
  productViewsFromSuspendedShops: number;
  uniqueInterestedCustomers: number;
  favourites: number;
  addToCartAttempts: number;
  checkoutAttempts: number;
  productEnquiryAttempts: number;
  availabilityRequests: number;
  bySource: Record<string, number>;
  topRequestedProducts: Array<{
    productId: string;
    productName: string;
    shopName: string;
    image: string;
    count: number;
  }>;
  highestInterestSuspendedShops: Array<{
    shopId: string;
    shopName: string;
    profileImage: string;
    missedProfileVisits: number;
    productViews: number;
    uniqueInterestedCustomers: number;
    availabilityRequests: number;
    favourites: number;
    addToCartAttempts: number;
    checkoutAttempts: number;
    productEnquiryAttempts: number;
  }>;
}

interface OpportunityEvent {
  id: string;
  shopName: string;
  productName: string;
  eventType: string;
  source: string;
  createdAt: string;
}

type RangeKey = "7" | "30" | "90" | "all";

const RANGES: Array<{ key: RangeKey; label: string }> = [
  { key: "7", label: "Last 7 days" },
  { key: "30", label: "Last 30 days" },
  { key: "90", label: "Last 90 days" },
  { key: "all", label: "All time" },
];

export default function AdminOpportunitiesPage() {
  const [data, setData] = useState<AdminOpportunitySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<RangeKey>("30");
  const [eventsExpanded, setEventsExpanded] = useState(false);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [events, setEvents] = useState<OpportunityEvent[]>([]);
  const [eventsTotal, setEventsTotal] = useState(0);

  const buildUrl = useCallback(() => {
    const params = new URLSearchParams();
    if (range !== "all") params.set("days", range);
    const query = params.toString();
    return query ? `/api/admin/shop-opportunities?${query}` : "/api/admin/shop-opportunities";
  }, [range]);

  useEffect(() => {
    let active = true;
    fetch(buildUrl())
      .then((res) => {
        if (!res.ok) throw new Error("Failed");
        return res.json();
      })
      .then((json) => {
        if (!active) return;
        setData(json.summary ?? null);
      })
      .catch(() => {
        if (active) setData(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [buildUrl]);

  const inspectEvents = async () => {
    setEventsLoading(true);
    setEventsError(null);
    setEventsExpanded(true);
    try {
      const params = new URLSearchParams();
      if (range !== "all") params.set("days", range);
      const query = params.toString();
      const response = await fetch(`/api/admin/shop-opportunities/events${query ? `?${query}` : ""}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load event records");
      setEvents(result.events || []);
      setEventsTotal(result.total || 0);
    } catch (error) {
      setEventsError(error instanceof Error ? error.message : "Could not load event records");
      setEvents([]);
      setEventsTotal(0);
    } finally {
      setEventsLoading(false);
    }
  };

  const metrics = data
    ? [
      { label: "Active shops", value: data.activeShops, icon: Store },
      { label: "Notice / payment pending", value: data.noticePeriodShops, icon: Clock },
      { label: "Subscription-suspended shops", value: data.subscriptionSuspendedShops, icon: Store },
      { label: "Renewed shops (paid)", value: data.renewedShops, icon: Activity },
      { label: "Shop impressions", value: data.totalShopImpressions, icon: Activity },
      { label: "Unique shop profile visitors", value: data.uniqueShopProfileVisitors, icon: Users },
      { label: "Missed profile visits", value: data.missedProfileVisits, icon: Eye },
      { label: "Product impressions", value: data.totalProductImpressions, icon: ShoppingBag },
      { label: "Unique product viewers", value: data.uniqueProductViewers, icon: Eye },
      { label: "Product views from suspended shops", value: data.productViewsFromSuspendedShops, icon: ShoppingBag },
      { label: "Unique interested customers", value: data.uniqueInterestedCustomers, icon: Users },
      { label: "Favourites", value: data.favourites, icon: Heart },
      { label: "Add-to-cart attempts", value: data.addToCartAttempts, icon: ShoppingCart },
      { label: "Checkout attempts", value: data.checkoutAttempts, icon: CreditCard },
      { label: "Product enquiry attempts", value: data.productEnquiryAttempts, icon: HelpCircle },
      { label: "Availability notification requests", value: data.availabilityRequests, icon: Activity },
      ]
    : [];

  return (
    <div className="flex flex-col gap-3 p-3 sm:p-5">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold leading-tight">Missed Opportunities</h1>
          <p className="text-[11px] text-muted-foreground">
            Platform-wide missed-opportunity analytics derived from recorded activity events
          </p>
          <p className="text-[10px] text-muted-foreground">
            Subscription status counts are current; activity and paid subscription figures use the selected date range.
            Paid shops include both first-time activations and renewals.
          </p>
        </div>
        <div className="flex gap-1">
          {RANGES.map((option) => (
            <Button
              key={option.key}
              variant={range === option.key ? "default" : "outline"}
              size="sm"
              className="h-7 text-xs"
              disabled={eventsLoading}
              onClick={() => {
                setRange(option.key);
                setEventsExpanded(false);
                setEvents([]);
                setEventsTotal(0);
                setEventsError(null);
              }}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
        </div>
      ) : !data ? (
        <Card>
          <CardContent className="p-4 text-sm text-muted-foreground">Missed opportunity data is unavailable.</CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {metrics.map((metric) => (
              <Card key={metric.label}>
                <CardContent className="flex items-center gap-2 p-2.5">
                  <div className="shrink-0 rounded-lg bg-brand-soft p-1">
                    <metric.icon className="h-3.5 w-3.5 text-brand" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">{metric.value}</p>
                    <p className="truncate text-[9px] text-muted-foreground">{metric.label}</p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <Card>
              <CardContent className="flex flex-col gap-2 p-3">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                  <Trophy className="h-4 w-4 text-brand" />
                  Most requested products
                </h2>
                {data.topRequestedProducts.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">No product-level availability requests in this period.</p>
                ) : (
                  <ol className="divide-y divide-border">
                    {data.topRequestedProducts.map((entry, index) => (
                      <li key={entry.productId} className="flex items-center gap-2 py-2 text-xs">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-soft font-semibold text-brand">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{entry.productName}</p>
                          <p className="truncate text-[10px] text-muted-foreground">{entry.shopName}</p>
                        </div>
                        <Badge variant="outline" className="shrink-0 text-[10px]">
                          {entry.count} request{entry.count === 1 ? "" : "s"}
                        </Badge>
                      </li>
                    ))}
                  </ol>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex flex-col gap-2 p-3">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                  <Store className="h-4 w-4 text-brand" />
                  Highest customer interest while suspended
                </h2>
                <p className="text-[10px] text-muted-foreground">
                  Current subscription suspensions; activity is counted only from each shop&apos;s suspension date.
                </p>
                {data.highestInterestSuspendedShops.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">No recorded customer interest for suspended shops in this period.</p>
                ) : (
                  <ol className="divide-y divide-border">
                    {data.highestInterestSuspendedShops.map((shop, index) => (
                      <li key={shop.shopId} className="flex items-start gap-2 py-2 text-xs">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-soft font-semibold text-brand">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{shop.shopName}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {shop.uniqueInterestedCustomers} unique interested customer{shop.uniqueInterestedCustomers === 1 ? "" : "s"}
                          </p>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {shop.missedProfileVisits > 0 && <Badge variant="outline" className="text-[9px]">{shop.missedProfileVisits} profile visit{shop.missedProfileVisits === 1 ? "" : "s"}</Badge>}
                            {shop.productViews > 0 && <Badge variant="outline" className="text-[9px]">{shop.productViews} product view{shop.productViews === 1 ? "" : "s"}</Badge>}
                            {shop.availabilityRequests > 0 && <Badge variant="outline" className="text-[9px]">{shop.availabilityRequests} availability request{shop.availabilityRequests === 1 ? "" : "s"}</Badge>}
                            {shop.favourites > 0 && <Badge variant="outline" className="text-[9px]">{shop.favourites} favourite{shop.favourites === 1 ? "" : "s"}</Badge>}
                            {shop.addToCartAttempts > 0 && <Badge variant="outline" className="text-[9px]">{shop.addToCartAttempts} cart attempt{shop.addToCartAttempts === 1 ? "" : "s"}</Badge>}
                            {shop.checkoutAttempts > 0 && <Badge variant="outline" className="text-[9px]">{shop.checkoutAttempts} checkout attempt{shop.checkoutAttempts === 1 ? "" : "s"}</Badge>}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardContent className="flex flex-col gap-2 p-3">
              <h2 className="text-sm font-semibold">Discovery sources</h2>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(data.bySource).map(([source, count]) => (
                  <Badge key={source} variant="outline" className="text-[10px]">
                    {source}: {count}
                  </Badge>
                ))}
              </div>
              <p className="text-[9px] text-muted-foreground">
                These figures are missed-opportunity measurements from recorded events, not sales or revenue.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex flex-col gap-2 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold">Suspended-shop event records</h2>
                  <p className="text-[10px] text-muted-foreground">
                    Event rows omit customer identifiers and require shop-read permission.
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={eventsLoading}
                  onClick={() => {
                    if (eventsExpanded) setEventsExpanded(false);
                    else void inspectEvents();
                  }}
                >
                  {eventsLoading ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                  {eventsExpanded ? "Hide records" : "Inspect records"}
                </Button>
              </div>
              {eventsExpanded && (
                eventsLoading ? (
                  <div className="flex justify-center py-4">
                    <Loader2 className="h-5 w-5 animate-spin text-brand" />
                  </div>
                ) : eventsError ? (
                  <p role="alert" className="text-xs text-destructive">{eventsError}</p>
                ) : events.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No suspended-shop event records in this period.</p>
                ) : (
                  <>
                    <p className="text-[10px] text-muted-foreground">
                      Showing {events.length} of {eventsTotal} event records.
                    </p>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[560px] text-left text-xs">
                        <thead>
                          <tr className="border-b border-border text-[10px] text-muted-foreground">
                            <th className="py-2 pr-3 font-medium">Date</th>
                            <th className="py-2 pr-3 font-medium">Shop</th>
                            <th className="py-2 pr-3 font-medium">Event</th>
                            <th className="py-2 pr-3 font-medium">Product</th>
                            <th className="py-2 font-medium">Source</th>
                          </tr>
                        </thead>
                        <tbody>
                          {events.map((event) => (
                            <tr key={event.id} className="border-b border-border last:border-0">
                              <td className="py-2 pr-3 whitespace-nowrap">{new Date(event.createdAt).toLocaleString()}</td>
                              <td className="py-2 pr-3">{event.shopName}</td>
                              <td className="py-2 pr-3 capitalize">{event.eventType.replace(/([a-z])([A-Z])/g, "$1 $2")}</td>
                              <td className="py-2 pr-3">{event.productName || "—"}</td>
                              <td className="py-2">{event.source}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

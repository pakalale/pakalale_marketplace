"use client";

import { useEffect, useState, useCallback } from "react";
import { Activity, Loader2, Users, Eye, ShoppingBag, Heart, ShoppingCart, CreditCard, HelpCircle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface AdminOpportunitySummary {
  totalShopImpressions: number;
  uniqueShopProfileVisitors: number;
  totalProductImpressions: number;
  uniqueProductViewers: number;
  uniqueInterestedCustomers: number;
  favourites: number;
  addToCartAttempts: number;
  checkoutAttempts: number;
  productEnquiryAttempts: number;
  availabilityRequests: number;
  bySource: Record<string, number>;
  topRequestedProducts: Array<{ productId: string; count: number }>;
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

  const metrics = data
    ? [
        { label: "Shop impressions", value: data.totalShopImpressions, icon: Activity },
        { label: "Unique shop profile visitors", value: data.uniqueShopProfileVisitors, icon: Users },
        { label: "Product impressions", value: data.totalProductImpressions, icon: ShoppingBag },
        { label: "Unique product viewers", value: data.uniqueProductViewers, icon: Eye },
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
        </div>
        <div className="flex gap-1">
          {RANGES.map((option) => (
            <Button
              key={option.key}
              variant={range === option.key ? "default" : "outline"}
              size="sm"
              className="h-7 text-xs"
              onClick={() => {
                setRange(option.key);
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
              <h2 className="text-sm font-semibold">Most requested products</h2>
              {data.topRequestedProducts.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">No product-level availability requests in this period.</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {data.topRequestedProducts.map((entry) => (
                    <li key={entry.productId} className="flex items-center justify-between text-xs">
                      <span className="truncate">{entry.productId}</span>
                      <span className="shrink-0 text-muted-foreground">{entry.count} request(s)</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-[9px] text-muted-foreground">
                These figures are missed-opportunity measurements from recorded events, not sales or revenue.
              </p>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

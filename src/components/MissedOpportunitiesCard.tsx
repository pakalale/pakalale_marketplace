"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { useAuthStore } from "@/store/authStore";

interface ShopOpportunitySummary {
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
}

/**
 * Missed Opportunities card for the shop owner dashboard. Data comes from
 * the recorded opportunity events via the /api/shop-opportunities endpoint.
 * These figures are missed-opportunity measurements, not completed sales.
 */
export default function MissedOpportunitiesCard() {
  const { user } = useAuthStore();
  const [summary, setSummary] = useState<ShopOpportunitySummary | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    fetch(`/api/shop-opportunities?shopId=${user.id}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (!data || !data.summary) {
          setError(true);
          return;
        }
        setSummary(data.summary);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  return (
    <Card className="border-border bg-card">
      <CardContent className="flex flex-col gap-2 p-3">
        <h2 className="text-sm font-semibold">Missed Opportunities</h2>
        {error ? (
          <p className="text-[11px] text-muted-foreground">Missed opportunity data is unavailable.</p>
        ) : !summary ? (
          <p className="text-[11px] text-muted-foreground">Loading missed opportunity data…</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              <div>
                <p className="text-sm font-bold">{summary.totalShopImpressions}</p>
                <p className="text-[9px] text-muted-foreground">Shop impressions</p>
              </div>
              <div>
                <p className="text-sm font-bold">{summary.uniqueShopProfileVisitors}</p>
                <p className="text-[9px] text-muted-foreground">Unique profile visitors</p>
              </div>
              <div>
                <p className="text-sm font-bold">{summary.totalProductImpressions}</p>
                <p className="text-[9px] text-muted-foreground">Product impressions</p>
              </div>
              <div>
                <p className="text-sm font-bold">{summary.uniqueProductViewers}</p>
                <p className="text-[9px] text-muted-foreground">Unique product viewers</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              <div>
                <p className="text-sm font-bold">{summary.uniqueInterestedCustomers}</p>
                <p className="text-[9px] text-muted-foreground">Unique interested customers</p>
              </div>
              <div>
                <p className="text-sm font-bold">{summary.favourites}</p>
                <p className="text-[9px] text-muted-foreground">Favourites</p>
              </div>
              <div>
                <p className="text-sm font-bold">{summary.addToCartAttempts}</p>
                <p className="text-[9px] text-muted-foreground">Cart attempts</p>
              </div>
              <div>
                <p className="text-sm font-bold">{summary.checkoutAttempts}</p>
                <p className="text-[9px] text-muted-foreground">Checkout attempts</p>
              </div>
            </div>
            <p className="text-[9px] text-muted-foreground">
              These figures are missed-opportunity measurements from recorded events, not completed sales or revenue.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

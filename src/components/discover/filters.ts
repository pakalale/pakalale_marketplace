"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";

export type SortKey = "best" | "newest" | "price_asc" | "price_desc" | "ending";

export const SORT_LABELS: Record<SortKey, string> = {
  best: "Best match",
  newest: "Newest",
  price_asc: "Price: low to high",
  price_desc: "Price: high to low",
  ending: "Ending soon",
};

export interface Filters {
  markets: string[];
  min: string;
  max: string;
  inStock: boolean;
  verified: boolean;
  onSale: boolean;
  sort: SortKey | null;
}

export const NO_FILTERS: Filters = { markets: [], min: "", max: "", inStock: false, verified: false, onSale: false, sort: null };

const KEYS = ["markets", "min", "max", "inStock", "verified", "onSale", "sort"] as const;

export function parseFilters(params: URLSearchParams): Filters {
  const sort = params.get("sort");
  return {
    markets: (params.get("markets") ?? "").split(",").filter(Boolean),
    min: params.get("min") ?? "",
    max: params.get("max") ?? "",
    inStock: params.get("inStock") === "1",
    verified: params.get("verified") === "1",
    onSale: params.get("onSale") === "1",
    sort: sort && sort in SORT_LABELS ? (sort as SortKey) : null,
  };
}

/** Writes filters into a query string; empty ones are left out. */
export function writeFilters(params: URLSearchParams, f: Filters) {
  for (const key of KEYS) params.delete(key);
  if (f.markets.length) params.set("markets", f.markets.join(","));
  if (f.min.trim()) params.set("min", f.min.trim());
  if (f.max.trim()) params.set("max", f.max.trim());
  if (f.inStock) params.set("inStock", "1");
  if (f.verified) params.set("verified", "1");
  if (f.onSale) params.set("onSale", "1");
  if (f.sort) params.set("sort", f.sort);
  return params;
}

/** How many filters are on (sort isn't a filter): the number on the Filters chip. */
export function activeCount(f: Filters) {
  return (f.markets.length ? 1 : 0) + (f.min || f.max ? 1 : 0) + Number(f.inStock) + Number(f.verified) + Number(f.onSale);
}

/** Filters kept in the address, so a filtered page can be shared and Back works. */
export function useUrlFilters() {
  const params = useSearchParams();
  const pathname = usePathname();
  const key = params.toString();
  const filters = useMemo(() => parseFilters(new URLSearchParams(key)), [key]);
  const setFilters = useCallback(
    (next: Filters) => {
      const query = writeFilters(new URLSearchParams(window.location.search), next).toString();
      // Not the router: it would ask the server for the page again before anything changes.
      window.history.replaceState(null, "", query ? `${pathname}?${query}` : pathname);
    },
    [pathname]
  );
  return { filters, setFilters };
}

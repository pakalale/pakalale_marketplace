"use client";

import { useState } from "react";
import { MapPin } from "lucide-react";

export interface TrendBarPoint {
  label: string;
  value: number;
  secondary?: number;
}

export function TrendBarChart({
  data,
  valuePrefix = "",
  secondaryLabel,
  primaryLabel = "Value",
  barColor = "bg-primary",
  heightClass = "h-40",
  allowTableToggle = true,
}: {
  data: TrendBarPoint[];
  valuePrefix?: string;
  primaryLabel?: string;
  secondaryLabel?: string;
  barColor?: string;
  heightClass?: string;
  allowTableToggle?: boolean;
}) {
  const [asTable, setAsTable] = useState(false);
  const maxVal = Math.max(1, ...data.map((d) => d.value));

  if (data.length === 0) {
    return (
      <div className="flex h-32 items-center justify-center text-xs text-muted-foreground">
        No data recorded in this period
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {allowTableToggle && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setAsTable((prev) => !prev)}
            className="text-[11px] font-semibold text-brand hover:underline"
          >
            {asTable ? "View as chart" : "View as table"}
          </button>
        </div>
      )}

      {asTable ? (
        <div className="max-h-48 overflow-y-auto rounded-lg border border-border">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/60 text-muted-foreground">
                <th className="px-2.5 py-1.5 text-left font-medium">Period</th>
                <th className="px-2.5 py-1.5 text-right font-medium">{primaryLabel}</th>
                {secondaryLabel && (
                  <th className="px-2.5 py-1.5 text-right font-medium">{secondaryLabel}</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.map((item, idx) => (
                <tr key={`tbl-${item.label}-${idx}`} className="hover:bg-muted/40">
                  <td className="px-2.5 py-1.5 font-medium">{item.label}</td>
                  <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums">
                    {valuePrefix}
                    {item.value.toLocaleString()}
                  </td>
                  {secondaryLabel && (
                    <td className="px-2.5 py-1.5 text-right text-muted-foreground tabular-nums">
                      {item.secondary !== undefined ? `${valuePrefix}${item.secondary.toLocaleString()}` : "—"}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div className={`flex items-end gap-1.5 ${heightClass} pt-5`}>
            {data.map((item, idx) => {
              const pct = Math.max(4, Math.round((item.value / maxVal) * 100));
              const isPeak = item.value > 0 && item.value === maxVal;
              return (
                <div
                  key={`${item.label}-${idx}`}
                  className="group relative flex-1 flex flex-col items-center justify-end h-full min-w-0"
                >
                  {isPeak && (
                    <span className="mb-1 text-[10px] font-semibold text-foreground tabular-nums">
                      {valuePrefix}
                      {item.value.toLocaleString()}
                    </span>
                  )}
                  <div className="pointer-events-none absolute -top-2 z-10 hidden group-hover:block rounded bg-popover px-2 py-1 text-[10px] font-medium text-popover-foreground shadow border border-border whitespace-nowrap">
                    {item.label}: {valuePrefix}
                    {item.value.toLocaleString()}
                    {secondaryLabel && item.secondary !== undefined
                      ? ` · ${secondaryLabel}: ${item.secondary.toLocaleString()}`
                      : ""}
                  </div>
                  <div
                    className={`w-full max-w-8 rounded-t-sm transition-all ${barColor} opacity-85 group-hover:opacity-100`}
                    style={{ height: `${item.value === 0 ? 4 : pct}%` }}
                    aria-label={`${item.label} ${primaryLabel}: ${item.value}`}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-1.5">
            {data.map((item, idx) => (
              <div
                key={`lbl-${item.label}-${idx}`}
                className="flex-1 text-center text-[9px] text-muted-foreground truncate"
              >
                {item.label}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function HorizontalBreakdown({
  items,
  valuePrefix = "K",
  emptyText = "No breakdown data yet",
}: {
  items: Array<{ label: string; sublabel?: string; value: number }>;
  valuePrefix?: string;
  emptyText?: string;
}) {
  const maxVal = Math.max(1, ...items.map((i) => i.value));
  if (items.length === 0) {
    return <p className="text-xs text-muted-foreground py-4 text-center">{emptyText}</p>;
  }

  return (
    <div className="space-y-2.5">
      {items.map((item) => {
        const pct = Math.max(4, Math.round((item.value / maxVal) * 100));
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="font-medium truncate">
                {item.label}
                {item.sublabel && (
                  <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">
                    ({item.sublabel})
                  </span>
                )}
              </span>
              <span className="font-semibold shrink-0">
                {valuePrefix}
                {item.value.toLocaleString()}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-brand transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export interface MapLocationMarker {
  id: string;
  name: string;
  slug: string;
  status: string;
  shopCount: number;
  activeUsers: number;
  physicalVisits: number;
  remoteVisits: number;
  coordinates: { lat: number; lng: number };
}

const REGION_BOUNDS = {
  zambia: { label: "All Zambia", minLat: -18.2, maxLat: -8.2, minLng: 21.8, maxLng: 33.8 },
  lusaka: { label: "Lusaka Metro", minLat: -15.65, maxLat: -15.2, minLng: 28.1, maxLng: 28.55 },
};

export function ZambiaLocationMap({
  locations,
  selectedSlug,
  onSelect,
}: {
  locations: MapLocationMarker[];
  selectedSlug?: string | null;
  onSelect: (slug: string) => void;
}) {
  const [region, setRegion] = useState<keyof typeof REGION_BOUNDS>("zambia");
  const bounds = REGION_BOUNDS[region];

  const project = (lat: number, lng: number) => {
    const x = ((lng - bounds.minLng) / (bounds.maxLng - bounds.minLng)) * 100;
    const y = ((bounds.maxLat - lat) / (bounds.maxLat - bounds.minLat)) * 100;
    return {
      x: Math.max(4, Math.min(96, x)),
      y: Math.max(6, Math.min(94, y)),
      inView:
        lat >= bounds.minLat - 0.5 &&
        lat <= bounds.maxLat + 0.5 &&
        lng >= bounds.minLng - 0.5 &&
        lng <= bounds.maxLng + 0.5,
    };
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {(Object.keys(REGION_BOUNDS) as Array<keyof typeof REGION_BOUNDS>).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setRegion(key)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                region === key
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              {REGION_BOUNDS[key].label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 inline-block" /> Active
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500 inline-block" /> Coming Soon
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-400 inline-block" /> Inactive
          </span>
        </div>
      </div>

      <div className="relative h-72 w-full rounded-xl border border-border bg-gradient-to-br from-primary/5 via-background to-brand/5 overflow-hidden">
        {/* Subtle grid */}
        <svg className="absolute inset-0 h-full w-full opacity-20" aria-hidden="true">
          <defs>
            <pattern id="loc-grid" width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M 32 0 L 0 0 0 32" fill="none" stroke="currentColor" strokeWidth="0.5" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#loc-grid)" />
        </svg>

        {/* Reference cities when viewing full Zambia */}
        {region === "zambia" && (
          <>
            <span className="absolute left-[53%] top-[44%] text-[10px] font-medium text-muted-foreground/60 pointer-events-none">
              Lusaka
            </span>
            <span className="absolute left-[54%] top-[71%] text-[10px] font-medium text-muted-foreground/60 pointer-events-none">
              Lusaka
            </span>
          </>
        )}

        {locations.map((loc) => {
          const { x, y, inView } = project(loc.coordinates.lat, loc.coordinates.lng);
          if (!inView) return null;
          const isSelected = selectedSlug === loc.slug;
          // CBU slug removed - only CBD hierarchy remains
const isCbu = false;
          const color =
            loc.status === "active"
              ? "bg-emerald-500 ring-emerald-500/30"
              : loc.status === "coming_soon"
              ? "bg-amber-500 ring-amber-500/30"
              : "bg-slate-400 ring-slate-400/30";
          const sizePx = Math.min(28, Math.max(12, 12 + loc.shopCount + Math.floor(loc.activeUsers / 5)));

          return (
            <button
              key={loc.id}
              type="button"
              onClick={() => onSelect(loc.slug)}
              style={{ left: `${x}%`, top: `${y}%` }}
              className="group absolute -translate-x-1/2 -translate-y-1/2 focus:outline-none z-10"
              title={`${loc.name}: ${loc.shopCount} shops, ${loc.activeUsers} active users`}
            >
              <span
                style={{ width: `${sizePx}px`, height: `${sizePx}px` }}
                className={`flex items-center justify-center rounded-full text-white shadow ring-4 transition-transform ${color} ${
                  isSelected || isCbu ? "scale-125 ring-brand/40" : "group-hover:scale-110"
                }`}
              >
                <MapPin className="h-3 w-3" />
              </span>
              <span
                className={`mt-1 block rounded px-1.5 py-0.5 text-[10px] font-semibold shadow-sm whitespace-nowrap ${
                  isSelected
                    ? "bg-brand text-white"
                    : "bg-card/95 text-foreground border border-border"
                }`}
              >
                loc.name
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

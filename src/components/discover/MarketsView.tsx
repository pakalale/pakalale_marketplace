"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useKept } from "@/lib/pageMemory";
import { Banner, Button, Chip, ChipRow, EmptyState, IconButton, MarketCard, SearchField, SheetOrDialog, Skeleton, showToast } from "@/components/pk";
import { Icons } from "@/components/icons";
import { plural } from "@/lib/format";
import { marketImage } from "@/lib/marketImages";
import { useAuthStore } from "@/store/authStore";
import { InnerBars, PageHead, useSignedInCustomer } from "./shared";

const MarketsMap = dynamic(() => import("./MarketsMap"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-fill-muted" />,
});

interface Market {
  id: string;
  slug: string;
  name: string;
  image: string | null;
  area: string | null;
  shopCount: number;
  productCount: number;
  hours: string | null;
  status: { label: string; tone: "success" | "warning" | "muted" } | null;
  lat: number | null;
  lng: number | null;
  uniqueVisitors?: number;
  onlineVisitors?: number;
}

type Sort = "nearest" | "shops";
type Origin = { lat: number; lng: number; from: "market" | "device" };

/** Straight-line distance in km; good enough to put markets in order. */
function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

const isOpen = (m: Market) => m.status !== null && m.status.tone !== "muted";

export function MarketsView() {
  const router = useRouter();
  const signedIn = useSignedInCustomer();
  const isGuest = useAuthStore((s) => !s.isAuthenticated);
  const [data, setData] = useKept<{ markets: Market[]; viewerMarket: string | null } | null>("markets", null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Kept with the list, so coming back shows it the way it was left.
  const [q, setQ] = useKept("markets:q", "");
  const [sort, setSort] = useKept<Sort | null>("markets:sort", null);
  const [openOnly, setOpenOnly] = useKept("markets:open", false);
  const [device, setDevice] = useKept<Origin | null>("markets:near", null);
  const [locating, setLocating] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/discover/markets")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((d) => {
        if (!active) return;
        setData(d);
        setFailed(false);
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [attempt, setData]);

  // Nearest is measured from where the visitor let us see them, else from their own market.
  const origin: Origin | null = useMemo(() => {
    if (device) return device;
    const own = data?.markets.find((m) => m.slug === data.viewerMarket);
    return own?.lat != null && own.lng != null ? { lat: own.lat, lng: own.lng, from: "market" } : null;
  }, [data, device]);
  const activeSort: Sort = sort ?? (origin ? "nearest" : "shops");

  const askLocation = () => {
    if (origin) {
      setSort("nearest");
      return;
    }
    if (!("geolocation" in navigator)) {
      showToast("This browser can't share your location");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setDevice({ lat: pos.coords.latitude, lng: pos.coords.longitude, from: "device" });
        setSort("nearest");
        setLocating(false);
      },
      () => {
        setLocating(false);
        showToast("Allow location to sort markets by distance");
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 }
    );
  };

  const { withShops, empty } = useMemo(() => {
    const all = data?.markets ?? [];
    const needle = q.trim().toLowerCase();
    const matched = all.filter((m) => !needle || m.name.toLowerCase().includes(needle) || (m.area ?? "").toLowerCase().includes(needle));
    const distance = (m: Market) => (origin && m.lat != null && m.lng != null ? km(origin, { lat: m.lat, lng: m.lng }) : Number.POSITIVE_INFINITY);
    const ordered = [...matched].sort((a, b) =>
      activeSort === "nearest"
        ? distance(a) - distance(b) || b.shopCount - a.shopCount
        : b.shopCount - a.shopCount || b.productCount - a.productCount || a.name.localeCompare(b.name)
    );
    return {
      withShops: ordered.filter((m) => m.shopCount > 0 && (!openOnly || isOpen(m))),
      // A market with no shops has nothing to open; it sorts last, under its own heading.
      empty: openOnly ? [] : ordered.filter((m) => m.shopCount === 0),
    };
  }, [data, q, origin, activeSort, openOnly]);

  const totalShops = data?.markets.reduce((sum, m) => sum + m.shopCount, 0) ?? 0;
  const summary = data ? `${plural(data.markets.length, "market")} · ${plural(totalShops, "shop")}` : null;
  const mapPoints = (data?.markets ?? [])
    .filter((m) => m.lat != null && m.lng != null)
    .map((m) => ({ slug: m.slug, name: m.name, lat: m.lat!, lng: m.lng!, note: m.shopCount ? plural(m.shopCount, "shop") : "No shops yet" }));
  const sellHere = isGuest ? (
    <Button variant="ghost" size="sm" href="/sell">
      Sell here
    </Button>
  ) : undefined;

  const search = (
    <SearchField label="Search markets" placeholder="Search markets" value={q} onChange={(e) => setQ(e.target.value)} className="lg:w-[280px]" />
  );

  return (
    <>
      <InnerBars
        title="Markets"
        backHref={signedIn ? "/customer" : "/"}
        phoneActions={<IconButton icon={Icons.map} label="Map of markets" onClick={() => setMapOpen(true)} />}
      />
      <div className="flex flex-col gap-3 px-4 pb-6 pt-3 lg:gap-4 lg:px-6 lg:pt-6">
        <PageHead
          title="Markets"
          summary={summary}
          action={
            <div className="flex items-center gap-3">
              {search}
              <Button variant="secondary" icon={Icons.map} onClick={() => setMapOpen(true)}>
                Map view
              </Button>
            </div>
          }
        />
        <div className="lg:hidden">{search}</div>
        <ChipRow label="Sort markets" className="lg:hidden">
          <Chip selected={activeSort === "nearest"} onClick={askLocation} aria-busy={locating}>
            {locating ? "Finding you…" : "Nearest first"}
          </Chip>
          <Chip selected={activeSort === "shops"} onClick={() => setSort("shops")}>
            Most shops
          </Chip>
          <Chip selected={openOnly} onClick={() => setOpenOnly((v) => !v)}>
            Open now
          </Chip>
        </ChipRow>

        {failed && !data ? (
          <Banner tone="danger" title="Markets didn't load" actions={<Button size="sm" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>}>
            Check your connection, then try again.
          </Banner>
        ) : !data ? (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3 lg:gap-4" aria-busy>
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-[88px] rounded-[var(--radius-lg)] lg:h-[286px]" />
            ))}
          </div>
        ) : withShops.length === 0 && empty.length === 0 ? (
          <EmptyState
            icon={Icons.markets}
            title={q ? `No markets match "${q}"` : "No markets open now"}
            action={
              <Button
                onClick={() => {
                  setQ("");
                  setOpenOnly(false);
                }}
              >
                Show all markets
              </Button>
            }
          >
            {q ? "Try the market's name or its area." : "Markets with opening hours show here while they're open."}
          </EmptyState>
        ) : (
          <>
            <div className="pk-stagger grid grid-cols-1 gap-3 lg:hidden">
              {withShops.map((m, i) => (
                <div key={m.slug} style={{ ["--i" as string]: i }}>
                  <MarketCard market={{ ...m, photo: marketImage(m.slug, m.image), href: `/markets/${m.slug}` }} />
                </div>
              ))}
            </div>
            <div className="pk-stagger hidden gap-4 lg:grid lg:grid-cols-3">
              {withShops.map((m, i) => (
                <div key={m.slug} style={{ ["--i" as string]: i }}>
                  <MarketCard variant="tile" market={{ ...m, photo: marketImage(m.slug, m.image), href: `/markets/${m.slug}` }} className="h-full" />
                </div>
              ))}
            </div>
            {empty.length > 0 && (
              <section className="flex flex-col gap-3 lg:mt-2" aria-labelledby="no-shops">
                <h2 id="no-shops" className="m-0 text-caption text-ink-muted lg:text-title-sm lg:font-semibold lg:text-ink">
                  No shops yet
                </h2>
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-3 lg:gap-4">
                  {empty.map((m) => (
                    <MarketCard key={m.slug} market={{ ...m, photo: marketImage(m.slug, m.image), href: `/markets/${m.slug}` }} action={sellHere} />
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>

      <SheetOrDialog open={mapOpen} onOpenChange={setMapOpen} title="Markets map" wide>
        {mapPoints.length > 0 ? (
          <div className="h-[60vh] max-h-[520px] min-h-[320px] overflow-hidden rounded-[var(--radius-md)]">
            {mapOpen && (
              <MarketsMap
                points={mapPoints}
                onOpen={(slug) => {
                  setMapOpen(false);
                  router.push(`/markets/${slug}`);
                }}
              />
            )}
          </div>
        ) : (
          <p className="m-0 text-body-sm text-ink-muted">No market has a map pin yet.</p>
        )}
      </SheetOrDialog>
    </>
  );
}

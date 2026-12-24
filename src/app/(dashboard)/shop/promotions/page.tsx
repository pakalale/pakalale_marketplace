"use client";

import { useEffect, useState } from "react";
import { Countdown } from "@/components/pk/Countdown";
import { useKept } from "@/lib/pageMemory";
import { Banner, Button, EmptyState } from "@/components/pk";
import { Icons } from "@/components/icons";
import { formatMoney } from "@/lib/format";

interface PromotionRow {
  id: string;
  postId: string | null;
  productId: string;
  productName: string | null;
  productSlug: string | null;
  productPhoto: string | null;
  promoPrice: number;
  normalPrice: number;
  startsAt: string;
  endsAt: string;
  stoppedAt: string | null;
  status: "scheduled" | "active" | "ended" | "stopped";
}

export default function ShopPromotionsPage() {
  const [promotions, setPromotions, known] = useKept<PromotionRow[]>("shop-promotions", []);
  // When the list was read, for "ends in N days".
  const [now, setNow] = useKept("shop-promotions:read", 0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stopping, setStopping] = useState<string | null>(null);
  const [extending, setExtending] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetch("/api/shop/promotions");
      if (!r.ok) throw new Error("promotions");
      const d = await r.json();
      setPromotions(d.promotions ?? []);
      setNow(Date.now());
    } catch {
      setError("Couldn't load your promotions.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading state for the fetch that follows
    void load();
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page opens
  }, []);

  const stop = async (id: string) => {
    setStopping(id);
    try {
      const r = await fetch("/api/shop/promotions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (r.ok) {
        await load();
      } else {
        const d = await r.json().catch(() => null);
        alert(d?.error ?? "Couldn't stop the promotion.");
      }
    } finally {
      setStopping(null);
    }
  };

  const extend = async (id: string) => {
    setExtending(id);
    try {
      const r = await fetch("/api/shop/promotions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, action: "extend", days: 7 }),
      });
      if (r.ok) {
        await load();
      } else {
        const d = await r.json().catch(() => null);
        alert(d?.error ?? "Couldn't extend the promotion.");
      }
    } finally {
      setExtending(null);
    }
  };

  if (loading && !known) {
    return (
      <Banner tone="info" title="Loading your promotions" className="mx-4 sm:mx-0">
        Please wait…
      </Banner>
    );
  }

  if (error && !known) {
    return (
      <Banner tone="danger" title="Couldn't load promotions" className="mx-4 sm:mx-0" actions={<Button size="sm" onClick={() => void load()}>Try again</Button>}>
        {error}
      </Banner>
    );
  }

  return (
    <>
      <div className="mx-auto max-w-3xl px-4 py-6">
        <h1 className="text-2xl font-bold mb-4">Promotions</h1>
        {promotions.length === 0 ? (
          <EmptyState icon={Icons.deals} title="No promotions yet" action={<Button variant="primary" href="/shop/products">Go to your products</Button>}>
            Create a promotion from a product page to start.
          </EmptyState>
        ) : (
          <div className="flex flex-col gap-3">
            {promotions.map((p) => {
              const end = new Date(p.endsAt).getTime();
              const start = new Date(p.startsAt).getTime();
              const now = Date.now();
              const diffEnd = end - now;
              const diffStart = start - now;
              const ended = diffEnd < 0;
              const scheduled = diffStart > 0 && !ended;
              return (
                <div key={p.id} className="flex items-center gap-3 rounded-lg border border-line bg-surface p-4">
                  <div className="size-12 flex-none rounded-md bg-fill-muted" />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-ink truncate">{p.productName ?? "Product"}</p>
                    <p className="text-sm text-ink-muted">
                      {formatMoney(p.promoPrice)} (was {formatMoney(p.normalPrice)})
                    </p>
                    <p className="text-xs text-ink-muted mt-1">
                      {p.status === "scheduled" ? "Starts in " : "Ends in "}
                      <Countdown endsAt={p.status === "scheduled" ? p.startsAt : p.endsAt} />
                    </p>
                  </div>
                  {p.status === "active" && !ended && (
                    <div className="flex gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={extending === p.id}
                        onClick={() => void extend(p.id)}
                      >
                        Extend 7 days
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={stopping === p.id}
                        onClick={() => void stop(p.id)}
                      >
                        Stop early
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
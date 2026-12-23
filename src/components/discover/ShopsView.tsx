"use client";

import { useEffect, useState } from "react";
import { useKept } from "@/lib/pageMemory";
import { Banner, Button, EmptyState, SearchField, ShopCard, Skeleton, showToast } from "@/components/pk";
import { Icons } from "@/components/icons";
import type { ShopHit } from "@/lib/shopCards";
import { InnerBars, PageHead, useFollowShops, useSignedInCustomer } from "./shared";

interface Listing {
  q: string;
  page: number;
  following: ShopHit[];
  shops: ShopHit[];
  hasMore: boolean;
}

async function fetchShops(q: string, page: number): Promise<Omit<Listing, "q" | "page">> {
  const res = await fetch(`/api/discover/shops?${new URLSearchParams({ q, page: String(page) })}`);
  if (!res.ok) throw new Error("shops");
  return res.json();
}

export function ShopsView() {
  const signedIn = useSignedInCustomer();
  const follow = useFollowShops();
  const [q, setQ] = useKept("shops:q", "");
  const [list, setList] = useKept<Listing | null>("shops", null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const term = q.trim();

  useEffect(() => {
    let active = true;
    const t = setTimeout(
      () => {
        fetchShops(term, 1)
          .then((d) => {
            if (!active) return;
            setList((l) => {
              // Coming back to a longer list: refresh what is there and leave the reader's place alone.
              if (l && l.q === term && l.page > 1) {
                const fresh = new Map([...d.following, ...d.shops].map((s) => [s.id, s]));
                const followed = new Set(d.following.map((s) => s.id));
                return { ...l, following: d.following, shops: l.shops.filter((s) => !followed.has(s.id)).map((s) => fresh.get(s.id) ?? s) };
              }
              return { ...d, q: term, page: 1 };
            });
            setFailed(false);
          })
          .catch(() => active && setFailed(true));
      },
      term ? 250 : 0
    );
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [term, attempt, setList]);

  const more = async () => {
    if (!list) return;
    setLoadingMore(true);
    try {
      const next = await fetchShops(list.q, list.page + 1);
      // A new search may have replaced the list while this page loaded.
      setList((l) => {
        if (!l || l.q !== list.q || l.page !== list.page) return l;
        const seen = new Set([...l.following, ...l.shops].map((s) => s.id));
        return { ...l, page: l.page + 1, shops: [...l.shops, ...next.shops.filter((s) => !seen.has(s.id))], hasMore: next.hasMore };
      });
    } catch {
      showToast("Couldn't load more shops. Try again.");
    } finally {
      setLoadingMore(false);
    }
  };

  const cards = (shops: ShopHit[]) => (
    <div className="pk-stagger grid grid-cols-1 gap-3 lg:grid-cols-2">
      {shops.map((s, i) => (
        <div key={s.id} style={{ ["--i" as string]: i % 24 }}>
          <ShopCard shop={{ ...s, href: `/s/${s.id}` }} following={follow.isFollowing(s)} onFollow={() => void follow.toggle(s)} />
        </div>
      ))}
    </div>
  );

  const search = <SearchField label="Search shops" placeholder="Search shops" value={q} onChange={(e) => setQ(e.target.value)} className="lg:w-[280px]" />;

  return (
    <>
      <InnerBars title="Shops" backHref={signedIn ? "/customer" : "/"} />
      <div className="flex flex-col gap-4 px-4 pb-6 pt-3 lg:px-6 lg:pt-6">
        <PageHead title="Shops" summary={null} action={search} />
        <div className="lg:hidden">{search}</div>

        {failed && (!list || list.q !== term) ? (
          <Banner tone="danger" title="Shops didn't load" actions={<Button size="sm" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>}>
            Check your connection, then try again.
          </Banner>
        ) : !list ? (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2" aria-busy aria-label="Loading shops">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-[180px] rounded-[var(--radius-lg)]" />
            ))}
          </div>
        ) : list.following.length === 0 && list.shops.length === 0 ? (
          <EmptyState icon={Icons.shop} title={list.q ? `No shops match "${list.q}"` : "No shops yet"} action={list.q ? <Button onClick={() => setQ("")}>Show all shops</Button> : undefined}>
            {list.q ? "Try the shop's name, its market, or what it sells." : "Shops show here once they open on Pakalale."}
          </EmptyState>
        ) : (
          <>
            {list.following.length > 0 && (
              <section className="flex flex-col gap-3" aria-labelledby="shops-following">
                <h2 id="shops-following" className="m-0 text-title-sm font-semibold text-ink">
                  Shops you follow
                </h2>
                {cards(list.following)}
              </section>
            )}
            {list.shops.length > 0 && (
              <section className="flex flex-col gap-3" aria-labelledby="shops-more">
                <h2 id="shops-more" className={list.following.length ? "m-0 text-title-sm font-semibold text-ink" : "sr-only"}>
                  {list.following.length ? "More shops" : "All shops"}
                </h2>
                {cards(list.shops)}
              </section>
            )}
            {list.hasMore && (
              <div className="flex justify-center">
                <Button loading={loadingMore} onClick={() => void more()}>
                  Show more shops
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

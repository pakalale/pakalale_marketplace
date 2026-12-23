"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useKept } from "@/lib/pageMemory";
import { Avatar, Button, Meta, Picture, RailSection, Skeleton, VerifiedTick, showToast } from "@/components/pk";
import { plural } from "@/lib/format";

interface RailMarket {
  name: string;
  slug: string;
  image: string | null;
  shopCount: number;
  status: string | null;
}

interface RailShop {
  id: string;
  ownerId: string;
  name: string;
  logo: string | null;
  verified: boolean;
  marketName: string | null;
  productCount: number;
}

interface HomeRailProps {
  signedIn: boolean;
  /** "See all" and market rows; null while the public Markets page isn't built. */
  marketsHref: string | null;
  marketHref: (slug: string) => string | null;
  shopHref: (shop: RailShop) => string | null;
  /** The post page shows only the shops to follow. */
  markets?: boolean;
}

/** The desktop right rail on Home: markets near you, then shops to follow or "Sell on Pakalale". */
export function HomeRail({ signedIn, marketsHref, marketHref, shopHref, markets = true }: HomeRailProps) {
  const [data, setData] = useKept<{ markets: RailMarket[]; shops: RailShop[] } | null>("rail", null);
  const [following, setFollowing] = useKept<Record<string, boolean>>("follows", {});

  useEffect(() => {
    let active = true;
    fetch("/api/discover/rail")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && json) setData(json);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [signedIn, setData]);

  const toggleFollow = async (shop: RailShop) => {
    const now = !following[shop.id];
    setFollowing((f) => ({ ...f, [shop.id]: now }));
    try {
      const res = await fetch(`/api/shops/${shop.id}/follow`, { method: now ? "POST" : "DELETE" });
      if (!res.ok) throw new Error("follow");
      if (now) showToast(`Following ${shop.name}. Their posts come first in your feed.`);
    } catch {
      setFollowing((f) => ({ ...f, [shop.id]: !now }));
      showToast("Couldn't update. Try again.");
    }
  };

  return (
    <>
      {markets && (
        <RailSection
          title="Near you"
          action={
            marketsHref ? (
              <Link href={marketsHref} className="text-body-sm font-semibold text-ink-brand">
                See all
              </Link>
            ) : undefined
          }
        >
          {!data ? (
            <div className="flex flex-col gap-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-3">
                  <Skeleton className="size-12 rounded-[var(--radius-sm)]" />
                  <div className="flex flex-1 flex-col gap-2">
                    <Skeleton line className="w-2/3" />
                    <Skeleton line className="w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : data.markets.length === 0 ? (
            <p className="m-0 text-body-sm text-ink-muted">Markets show here once they open on Pakalale.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {data.markets.map((m) => {
                const href = marketHref(m.slug);
                const body = (
                  <>
                    <span className="block size-12 flex-none overflow-hidden rounded-[var(--radius-sm)]">
                      <Picture src={m.image} alt={m.name} sizes="48px" />
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-body font-medium text-ink">{m.name}</span>
                      <Meta items={[plural(m.shopCount, "shop"), m.status]} />
                    </span>
                  </>
                );
                return (
                  <li key={m.slug}>
                    {href ? (
                      <Link href={href} className="flex items-center gap-3 rounded-[var(--radius-sm)] hover:bg-[var(--fill-hover)]">
                        {body}
                      </Link>
                    ) : (
                      <div className="flex items-center gap-3">{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </RailSection>
      )}

      {signedIn
        ? data &&
          data.shops.length > 0 && (
            <RailSection
              title="Shops to follow"
              action={
                <Link href="/shops" className="text-body-sm font-semibold text-ink-brand">
                  See all
                </Link>
              }
            >
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {data.shops.map((shop) => {
                  const href = shopHref(shop);
                  return (
                    <li key={shop.id} className="flex items-center gap-3">
                      <Avatar name={shop.name} src={shop.logo} kind="shop" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="flex items-center gap-1 text-body font-medium text-ink">
                          {href ? (
                            <Link href={href} className="truncate hover:underline">
                              {shop.name}
                            </Link>
                          ) : (
                            <span className="truncate">{shop.name}</span>
                          )}
                          {shop.verified && <VerifiedTick />}
                        </span>
                        <Meta items={[shop.marketName, plural(shop.productCount, "product")]} />
                      </span>
                      <Button
                        size="sm"
                        variant={following[shop.id] ? "ghost" : "secondary"}
                        onClick={() => void toggleFollow(shop)}
                        aria-pressed={Boolean(following[shop.id])}
                      >
                        {following[shop.id] ? "Following" : "Follow"}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </RailSection>
          )
        : markets && (
            <RailSection title="Sell on Pakalale">
              <p className="m-0 text-body-sm text-ink-muted">Post your stock, take orders and get paid at your stall. Free to start.</p>
              <div>
                <Button href="/sell" size="sm">
                  Open a shop
                </Button>
              </div>
            </RailSection>
          )}
    </>
  );
}

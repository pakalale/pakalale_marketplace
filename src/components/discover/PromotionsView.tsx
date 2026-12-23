"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";
import { useKept } from "@/lib/pageMemory";
import { Banner, Button, Chip, ChipRow, EmptyState } from "@/components/pk";
import { Icons } from "@/components/icons";
import { plural } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";
import { useUrlFilters } from "./filters";
import { ProductBrowser, type BrowseResult } from "./ProductBrowser";
import { AdminBanner, InnerBars, PageHead, useSignedInCustomer } from "./shared";

type DealCategory = NonNullable<BrowseResult["dealCategories"]>[number];

export function PromotionsView() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const signedIn = useSignedInCustomer();
  const userLocation = useAuthStore((s) => (s.user?.role === "customer" ? s.user.location : null));
  const { filters, setFilters } = useUrlFilters();

  const category = params.get("category") ?? "";
  const endingSoon = params.get("endingSoon") === "1";
  const [result, setResult] = useKept<BrowseResult | null>("promotions", null);
  // Kept from the last answer that had them, so the chips don't flicker while loading.
  const [categories, setCategories] = useKept<DealCategory[]>("promotions:groups", []);
  const [markets, setMarkets] = useKept<BrowseResult["markets"]>("promotions:markets", []);
  const onResult = useCallback((r: BrowseResult) => {
    setResult(r);
    if (r.dealCategories) setCategories(r.dealCategories);
    setMarkets(r.markets);
  }, [setResult, setCategories, setMarkets]);

  // "Near me" is the customer's own market, shown only when it has deals.
  const loc = userLocation?.trim().toLowerCase();
  const nearMe = loc ? markets.find((m) => m.slug === loc || m.name.toLowerCase() === loc) : undefined;
  const nearMeOn = Boolean(nearMe && filters.markets.length === 1 && filters.markets[0] === nearMe.slug);

  const go = (next: { category?: string; endingSoon?: boolean }) => {
    const q = new URLSearchParams(params.toString());
    q.delete("category");
    q.delete("endingSoon");
    if (next.category) q.set("category", next.category);
    if (next.endingSoon) q.set("endingSoon", "1");
    const s = q.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  };

  const allOn = !category && !endingSoon;
  // No deals anywhere: the design shows only the empty state, without chips.
  const noDeals = allOn && filters.markets.length === 0 && result?.total === 0;
  const chips = (
    <div className="flex flex-col gap-3">
      <AdminBanner className="mx-4 lg:mx-0" />
      {result && result.endingToday > 0 && <EndingTodayBanner count={result.endingToday} onShow={() => go({ endingSoon: true })} />}
      {!noDeals && (
        <ChipRow label="Deal groups" className="px-4 lg:px-0">
          <Chip selected={allOn} onClick={() => go({})}>
            All promotions
          </Chip>
          <Chip selected={endingSoon} onClick={() => go({ endingSoon: !endingSoon, category })}>
            Ending soon
          </Chip>
          {categories.map((c) => (
            <Chip key={c.slug} selected={category === c.slug} onClick={() => go({ category: category === c.slug ? "" : c.slug, endingSoon })}>
              {c.name}
            </Chip>
          ))}
          {nearMe && (
            <Chip
              selected={nearMeOn}
              onClick={() =>
                setFilters({
                  ...filters,
                  markets: nearMeOn ? [] : [nearMe.slug],
                })
              }
            >
              Near me
            </Chip>
          )}
        </ChipRow>
      )}
    </div>
  );

  return (
    <>
      <InnerBars title="Promotions" backHref={signedIn ? "/customer" : "/"} />
      <div className="flex flex-col gap-3 pb-6 pt-3 lg:gap-4 lg:px-6 lg:pt-6">
        <ProductBrowser
          base={{ category: category || undefined, deals: true, endingSoon }}
          sorts={["ending", "newest", "price_asc", "price_desc"]}
          filterChips={false}
          bareWhenEmpty
          summary={(r) => `${plural(r.total, "promotion")} in ${plural(r.marketCount, "market")}`}
          head={({ summary, sort }) => (
            <PageHead
              title="Promotions"
              summary={noDeals ? null : summary && result && result.endingToday > 0 ? `${summary} · ${result.endingToday} end today` : summary}
              action={sort}
            />
          )}
          chips={chips}
          onResult={onResult}
          empty={
            allOn ? (
              <EmptyState
                icon={Icons.deals}
                title="No promotions right now"
                action={<Button href="/shops">Find shops to follow</Button>}
              >
                When a shop posts a promo, it shows here first. Follow shops to hear about their promotions.
              </EmptyState>
            ) : (
              <EmptyState
                icon={Icons.deals}
                title={endingSoon ? "Nothing ends soon" : "No promotions here right now"}
                action={<Button onClick={() => go({})}>See all promotions</Button>}
              >
                Other promotions are still running.
              </EmptyState>
            )
          }
        />
      </div>
    </>
  );
}

function EndingTodayBanner({ count, onShow }: { count: number; onShow: () => void }) {
  return (
    <Banner
      tone="warning"
      title={`${plural(count, "promotion ends", "promotions end")} today`}
      className="mx-4 lg:mx-0"
      actions={
        <Button variant="ghost" size="sm" onClick={onShow}>
          Show them
        </Button>
      }
    >
      {null}
    </Banner>
  );
}

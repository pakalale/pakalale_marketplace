"use client";

import Link from "next/link";
import { History, TrendingUp, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { DesktopActions } from "@/components/app/TopActions";
import { LookingForSheet } from "@/components/home/LookingForComposer";
import { Icons } from "@/components/icons";
import {
  Button,
  Chip,
  EmptyState,
  IconButton,
  ListRowSkeleton,
  MarketCard,
  ShopCard,
  Skeleton,
  Tabs,
  TopBarDesktop,
  showToast,
} from "@/components/pk";
import { loginHref } from "@/lib/authRedirect";
import { plural } from "@/lib/format";
import { useSignInPrompt } from "@/store/signInPromptStore";
import { ProductBrowser, type BrowseResult } from "./ProductBrowser";
import { PageHead, categoryIcon, useSignedInCustomer } from "./shared";

type Tab = "products" | "shops" | "markets";

interface ShopHit {
  id: string;
  ownerId: string;
  name: string;
  logo: string | null;
  verified: boolean;
  marketName: string | null;
  rating: number | null;
  reviewCount: number;
  productCount: number;
  thumbs: { src: string | null; alt: string }[];
  following: boolean;
}
interface MarketHit {
  name: string;
  slug: string;
  photo: string | null;
  shopCount: number;
  productCount: number;
}

const RECENT_KEY = "pakalale-recent-searches";

/** Logged-out visitors keep recent searches on this device only. */
function localRecent(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function saveLocalRecent(list: string[]) {
  localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 8)));
}

/** "jersey size L" → ["jersey size", "jersey", "size"]: shorter searches that may find something. */
function shorterSearches(q: string) {
  const words = q.split(/\s+/).filter(Boolean);
  if (words.length < 2) return [];
  const out = [words.slice(0, -1).join(" "), ...words.filter((w) => w.length >= 3)];
  return [...new Set(out.map((s) => s.toLowerCase()))].filter((s) => s !== q.toLowerCase()).slice(0, 3);
}

function SearchInput({ value, onSubmit, autoFocus, className }: { value: string; onSubmit: (q: string) => void; autoFocus?: boolean; className?: string }) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setText(value);
  }
  const input = useRef<HTMLInputElement>(null);
  return (
    <form
      role="search"
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        input.current?.blur();
        onSubmit(text.trim());
      }}
    >
      <label className="pk-search min-w-0 flex-1">
        <Icons.search className="pk-ico flex-none" aria-hidden />
        <input
          ref={input}
          type="search"
          enterKeyHint="search"
          aria-label="Search products, shops and markets"
          placeholder="Search products, shops, markets"
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => setText(e.target.value)}
        />
        {text && (
          <button
            type="button"
            className="grid size-8 flex-none place-items-center rounded-full text-ink-muted hover:text-ink"
            aria-label="Clear search"
            onClick={() => {
              setText("");
              input.current?.focus();
            }}
          >
            <X className="pk-ico-sm" aria-hidden />
          </button>
        )}
      </label>
    </form>
  );
}

function StartView({ signedIn, onPick }: { signedIn: boolean; onPick: (q: string) => void }) {
  const [recent, setRecent] = useState<string[] | null>(null);
  const [popular, setPopular] = useState<string[] | null>(null);
  const [categories, setCategories] = useState<{ name: string; slug: string; productCount: number }[] | null>(null);

  useEffect(() => {
    let active = true;
    const recentReq = signedIn
      ? fetch("/api/search/history?limit=20")
          .then((r) => (r.ok ? r.json() : { history: [] }))
          .then((d) => {
            const seen = new Set<string>();
            return ((d.history ?? []) as { query: string }[])
              .map((h) => h.query.trim())
              .filter((q) => q && !seen.has(q.toLowerCase()) && seen.add(q.toLowerCase()))
              .slice(0, 5);
          })
      : Promise.resolve(localRecent().slice(0, 5));
    recentReq.then((list) => active && setRecent(list)).catch(() => active && setRecent([]));
    fetch("/api/search/trending?limit=6")
      .then((r) => (r.ok ? r.json() : { trending: [] }))
      .then((d) => active && setPopular(((d.trending ?? []) as { query: string }[]).map((t) => t.query)))
      .catch(() => active && setPopular([]));
    fetch("/api/discover/categories")
      .then((r) => (r.ok ? r.json() : { categories: [] }))
      .then((d) => active && setCategories(d.categories ?? []))
      .catch(() => active && setCategories([]));
    return () => {
      active = false;
    };
  }, [signedIn]);

  const remove = async (q: string) => {
    setRecent((list) => list?.filter((x) => x !== q) ?? null);
    if (signedIn) {
      await fetch(`/api/search/history?query=${encodeURIComponent(q)}`, { method: "DELETE" }).catch(() => {});
    } else {
      saveLocalRecent(localRecent().filter((x) => x !== q));
    }
  };

  return (
    <div className="flex flex-col gap-6 pb-6 lg:max-w-[var(--feed-w)]">
      {recent && recent.length > 0 && (
        <section aria-labelledby="recent-title">
          <h2 id="recent-title" className="m-0 px-4 pb-1 text-caption font-semibold text-ink lg:px-0">
            Recent
          </h2>
          <ul className="m-0 list-none bg-surface p-0 lg:rounded-[var(--radius-lg)] lg:border lg:border-line">
            {recent.map((q) => (
              <li key={q} className="flex items-center border-b border-line last:border-b-0">
                <button type="button" className="flex min-h-12 flex-1 items-center gap-3 px-4 text-left text-body text-ink" onClick={() => onPick(q)}>
                  <History className="pk-ico text-ink-muted" aria-hidden />
                  {q}
                </button>
                <IconButton icon={X} label={`Remove "${q}" from recent searches`} onClick={() => void remove(q)} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {popular === null ? (
        <div className="flex gap-2 px-4 lg:px-0">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-8 w-28 rounded-full" />
          ))}
        </div>
      ) : (
        popular.length > 0 && (
          <section aria-labelledby="popular-title" className="flex flex-col gap-2 px-4 lg:px-0">
            <h2 id="popular-title" className="m-0 text-body font-semibold text-ink">
              Popular this week
            </h2>
            <div className="flex flex-wrap gap-2">
              {popular.map((q) => (
                <Chip key={q} icon={TrendingUp} onClick={() => onPick(q)}>
                  {q}
                </Chip>
              ))}
            </div>
          </section>
        )
      )}

      <section aria-labelledby="categories-title" className="flex flex-col gap-2 px-4 lg:px-0">
        <h2 id="categories-title" className="m-0 text-body font-semibold text-ink">
          Categories
        </h2>
        {categories === null ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 rounded-[var(--radius-md)]" />
            ))}
          </div>
        ) : categories.length === 0 ? (
          <p className="m-0 text-body-sm text-ink-muted">Categories show here once shops list products.</p>
        ) : (
          <ul className="pk-stagger m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-3">
            {categories.map((c, i) => {
              const Icon = categoryIcon(c.slug);
              return (
                <li key={c.slug} style={{ ["--i" as string]: i }}>
                  <Link
                    href={`/c/${c.slug}`}
                    className="flex h-full min-h-16 items-center gap-3 rounded-[var(--radius-md)] border border-line bg-surface p-3 hover:bg-[var(--fill-hover)]"
                  >
                    <span className="pk-row-icon size-10 bg-brand-soft text-ink-brand">
                      <Icon className="pk-ico" aria-hidden />
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="text-body-sm font-medium text-ink">{c.name}</span>
                      <span className="text-caption text-ink-muted">{plural(c.productCount, "product")}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

export function SearchView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  // Old /?category=<name> links arrive as /search?category=<name>; search for the name.
  const q = (params.get("q") ?? params.get("category") ?? "").trim();
  const tab = (["products", "shops", "markets"].includes(params.get("tab") ?? "") ? params.get("tab") : "products") as Tab;
  const signedIn = useSignedInCustomer();
  const askToSignIn = useSignInPrompt((s) => s.open);

  const [result, setResult] = useState<BrowseResult | null>(null);
  const [hits, setHits] = useState<{ q: string; shops: ShopHit[]; markets: MarketHit[] } | null>(null);
  const [following, setFollowing] = useState<Record<string, boolean>>({});
  const [lookingFor, setLookingFor] = useState(false);
  const recorded = useRef<string | null>(null);

  const go = useCallback(
    (next: string) => {
      if (!next) {
        router.push(pathname);
        return;
      }
      if (!signedIn) saveLocalRecent([next, ...localRecent().filter((x) => x.toLowerCase() !== next.toLowerCase())]);
      router.push(`/search?q=${encodeURIComponent(next)}`);
    },
    [pathname, router, signedIn]
  );

  useEffect(() => {
    if (!q) return;
    let active = true;
    fetch(`/api/discover/search?q=${encodeURIComponent(q)}`)
      .then((r) => (r.ok ? r.json() : { shops: [], markets: [] }))
      .then((d) => active && setHits({ q, shops: d.shops ?? [], markets: d.markets ?? [] }))
      .catch(() => active && setHits({ q, shops: [], markets: [] }));
    return () => {
      active = false;
    };
  }, [q]);

  const onResult = useCallback(
    (r: BrowseResult) => {
      setResult(r);
      // One history entry per search, with how many products it found (trending skips empty ones).
      if (signedIn && q && recorded.current !== q) {
        recorded.current = q;
        void fetch("/api/search/history", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: q, resultCount: r.total }),
        }).catch(() => {});
      }
    },
    [q, signedIn]
  );

  const setTab = (next: Tab) => {
    const p = new URLSearchParams(params.toString());
    if (next === "products") p.delete("tab");
    else p.set("tab", next);
    router.replace(`${pathname}?${p}`, { scroll: false });
  };

  const toggleFollow = async (shop: ShopHit) => {
    if (!signedIn) {
      askToSignIn({ title: "Sign in to follow shops", description: `${shop.name}'s posts will come first in your feed.`, onSignedIn: () => fetch(`/api/shops/${shop.id}/follow`, { method: "POST" }).then(() => undefined) });
      return;
    }
    const now = !(following[shop.id] ?? shop.following);
    setFollowing((f) => ({ ...f, [shop.id]: now }));
    const res = await fetch(`/api/shops/${shop.id}/follow`, { method: now ? "POST" : "DELETE" }).catch(() => null);
    if (!res?.ok) {
      setFollowing((f) => ({ ...f, [shop.id]: !now }));
      showToast("Couldn't update. Try again.");
    }
  };

  const postLookingFor = () => {
    if (!signedIn) {
      askToSignIn({ title: "Sign in to post", description: "Shops near you will see what you're looking for.", onSignedIn: () => `/search?q=${encodeURIComponent(q)}` });
      return;
    }
    setLookingFor(true);
  };

  const shopHref = (s: ShopHit) => (signedIn ? `/customer/profile/${s.ownerId}` : loginHref(`/customer/profile/${s.ownerId}`));
  const marketHref = (m: MarketHit) => (signedIn ? `/customer/locations/${m.slug}` : loginHref(`/customer/locations/${m.slug}`));
  const shops = hits?.q === q ? hits.shops : null;
  const markets = hits?.q === q ? hits.markets : null;

  const header = (
    <>
      <header className="pk-topbar pk-topbar-back pk-shell-mobile-only gap-2 pr-4">
        <IconButton icon={Icons.back} label="Back" onClick={() => (window.history.length > 1 ? router.back() : router.replace("/"))} />
        <SearchInput value={q} onSubmit={go} autoFocus={!q} className="flex min-w-0 flex-1" />
      </header>
      <TopBarDesktop search={<SearchInput value={q} onSubmit={go} className="flex min-w-0 flex-1" />} actions={<DesktopActions signedIn={signedIn} showCart />} />
    </>
  );

  if (!q) {
    return (
      <>
        {header}
        <div className="pt-3 lg:px-6 lg:pt-6">
          <StartView signedIn={signedIn} onPick={go} />
        </div>
      </>
    );
  }

  const counts = { products: result?.total, shops: shops?.length, markets: markets?.length };
  const tabs = (
    <Tabs<Tab>
      label="Results"
      className="bg-surface px-4 lg:bg-transparent lg:px-0"
      value={tab}
      onChange={setTab}
      options={[
        { value: "products", label: "Products", count: counts.products },
        { value: "shops", label: "Shops", count: counts.shops },
        { value: "markets", label: "Markets", count: counts.markets },
      ]}
    />
  );

  const noResults = (
    <div className="flex flex-col gap-6">
      <EmptyState
        icon={Icons.search}
        title={`No results for "${q}"`}
        action={
          <Button variant="primary" icon={Icons.featured} onClick={postLookingFor}>
            Post &ldquo;Looking for&rdquo;
          </Button>
        }
      >
        No shop has listed it yet. Ask the market: post it as Looking for, and shops nearby will reply with what they have.
      </EmptyState>
      {shorterSearches(q).length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="m-0 text-caption font-medium text-ink-muted">Try a shorter search</h2>
          <div className="flex flex-wrap gap-2">
            {shorterSearches(q).map((s) => (
              <Chip key={s} onClick={() => go(s)}>
                {s}
              </Chip>
            ))}
          </div>
        </section>
      )}
    </div>
  );

  return (
    <>
      {header}
      <div className="flex flex-col gap-3 pb-6 lg:gap-4 lg:px-6 lg:pt-6">
        {tab === "products" ? (
          <ProductBrowser
            base={{ q }}
            sorts={["best", "newest", "price_asc", "price_desc"]}
            summary={(r) => (r.marketCount > 1 ? `${plural(r.total, "product")} in ${r.marketCount} markets` : plural(r.total, "product"))}
            head={({ sort }) => (
              <>
                <PageHead
                  title={`Results for "${q}"`}
                  summary={result ? [plural(result.total, "product"), shops && plural(shops.length, "shop"), markets && plural(markets.length, "market")].filter(Boolean).join(" · ") : null}
                  action={sort}
                />
                {tabs}
              </>
            )}
            empty={noResults}
            onResult={onResult}
          />
        ) : (
          <>
            <div className="hidden lg:block">
              <PageHead title={`Results for "${q}"`} summary={null} />
            </div>
            {tabs}
            <div className="px-4 lg:px-0">
              {(tab === "shops" ? shops : markets) === null ? (
                <div className="flex flex-col gap-2">
                  <ListRowSkeleton />
                  <ListRowSkeleton />
                </div>
              ) : tab === "shops" ? (
                shops!.length === 0 ? (
                  <EmptyState icon={Icons.shop} title={`No shops match "${q}"`}>
                    Try the shop&rsquo;s name, or what it sells.
                  </EmptyState>
                ) : (
                  <div className="pk-stagger grid gap-3 lg:grid-cols-2">
                    {shops!.map((s, i) => (
                      <div key={s.id} style={{ ["--i" as string]: i }}>
                      <ShopCard
                        shop={{ name: s.name, logo: s.logo, verified: s.verified, marketName: s.marketName, rating: s.rating, reviewCount: s.reviewCount, productCount: s.productCount, thumbs: s.thumbs, href: shopHref(s) }}
                        following={following[s.id] ?? s.following}
                        onFollow={() => void toggleFollow(s)}
                      />
                      </div>
                    ))}
                  </div>
                )
              ) : markets!.length === 0 ? (
                <EmptyState icon={Icons.markets} title={`No markets match "${q}"`}>
                  Try the market&rsquo;s name or its area.
                </EmptyState>
              ) : (
                <div className="pk-stagger grid gap-3 lg:grid-cols-2">
                  {markets!.map((m, i) => (
                    <div key={m.slug} style={{ ["--i" as string]: i }}>
                      <MarketCard market={{ name: m.name, photo: m.photo, shopCount: m.shopCount, productCount: m.productCount, href: marketHref(m) }} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
      <LookingForSheet open={lookingFor} onOpenChange={setLookingFor} initialText={`Looking for ${q}`} />
    </>
  );
}

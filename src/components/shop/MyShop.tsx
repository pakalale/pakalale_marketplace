"use client";

import { useKept } from "@/lib/pageMemory";
import { cdnUrl } from "@/lib/cdnImage";
import Link from "next/link";
import { useCallback, useEffect, useState, type ElementType } from "react";
import { ListChecks, ShieldCheck } from "lucide-react";
import { Icons } from "@/components/icons";
import { Avatar, Banner, Button, EmptyState, IconButton, ShellColumns, Skeleton, StatusPill, type PillTone } from "@/components/pk";
import { shareLink } from "@/components/discover/shared";
import { formatMoney, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ShopDesktopBar, Stat } from "./ShopHome";
import { useAuthStore } from "@/store/authStore";
import { useOwnShop } from "./useOwnShop";

type Verification = "verified" | "in_review" | "info_requested" | "not_started" | "rejected" | "suspended";

interface MyShopData {
  shop: { id: string; name: string; logo: string | null; cover: string | null; category: string | null; marketName: string | null; verification: Verification };
  rating: number | null;
  reviews: number;
  followers: number;
  products: number;
  hidden: number;
  salesWeek: number;
  setup: { done: number; total: number };
  ideas: number;
}

const VERIFY: Record<Verification, { text: string; pill: string; tone: PillTone }> = {
  not_started: { text: "Not started", pill: "Not verified", tone: "neutral" },
  in_review: { text: "We're checking your documents", pill: "In review", tone: "warning" },
  info_requested: { text: "We need a little more from you", pill: "Action needed", tone: "warning" },
  verified: { text: "Buyers see the blue tick", pill: "Verified", tone: "success" },
  rejected: { text: "See what to fix and send again", pill: "Not accepted", tone: "danger" },
  suspended: { text: "Your shop is hidden from buyers", pill: "Suspended", tone: "danger" },
};

function Row({ icon: Icon, title, text, href, pill, first }: { icon: ElementType; title: string; text: string; href: string; pill?: { label: string; tone: PillTone }; first?: boolean }) {
  return (
    <li className={cn(!first && "border-t border-line")}>
      <Link href={href} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-fill-hover">
        <span className="grid size-10 flex-none place-items-center rounded-full bg-fill-muted text-ink">
          <Icon className="pk-ico" aria-hidden />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-body font-semibold text-ink">{title}</span>
          <span className="truncate text-body-sm text-ink-muted">{text}</span>
        </span>
        {pill && (
          <StatusPill tone={pill.tone} className="flex-none">
            {pill.label}
          </StatusPill>
        )}
        <Icons.open className="pk-ico flex-none text-ink-muted" aria-hidden />
      </Link>
    </li>
  );
}

/** My shop (Phase 5d): the shop as buyers know it, and the way to every shop tool. */
export function MyShop() {
  const user = useAuthStore((s) => s.user);
  const shop = useOwnShop(user?.id);
  const [data, setData] = useKept<MyShopData | null>("my-shop", null);
  const [state, setState] = useState<"loading" | "ready" | "error" | "none">(data ? "ready" : "loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    fetch("/api/shop/my-shop", { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 404) return "none" as const;
        if (!r.ok) throw new Error("my-shop");
        return (await r.json()) as MyShopData;
      })
      .then((d) => {
        if (!active) return;
        if (d === "none") return setState("none");
        setData(d);
        setState("ready");
      })
      .catch(() => active && setState((s) => (s === "ready" ? s : "error")));
    return () => {
      active = false;
    };
  }, [attempt, setData]);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  const share = data ? () => void shareLink(data.shop.name, `/s/${data.shop.id}`) : undefined;
  const phoneBar = (
    <header className="pk-topbar pk-shell-mobile-only">
      <h1 className="pk-topbar-title">My shop</h1>
      {share && <IconButton icon={Icons.share} label="Share my shop" onClick={share} />}
    </header>
  );

  let body;
  if (state === "none") {
    body = (
      <EmptyState icon={Icons.shop} title="Open your shop" action={<Button variant="primary" href="/shop/open">Open my shop</Button>}>
        Add your shop&rsquo;s name and market, and buyers can start ordering.
      </EmptyState>
    );
  } else if (state === "error") {
    body = (
      <div className="px-4 pt-3 lg:px-0 lg:pt-0">
        <Banner tone="danger" title="Your shop didn't load" actions={<Button size="sm" onClick={() => { setState("loading"); reload(); }}>Try again</Button>}>
          Check your connection, then try again.
        </Banner>
      </div>
    );
  } else if (!data) {
    body = (
      <div className="flex flex-col gap-3 px-4 pt-3 lg:px-0 lg:pt-0" aria-busy="true" aria-label="Loading your shop">
        <Skeleton className="h-[140px] rounded-[var(--radius-lg)]" />
        <div className="grid grid-cols-3 gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[88px] rounded-[var(--radius-lg)]" />
          ))}
        </div>
        <Skeleton className="h-[420px] rounded-[var(--radius-lg)]" />
      </div>
    );
  } else {
    const s = data.shop;
    const v = VERIFY[s.verification];
    const setupLeft = data.setup.done < data.setup.total;
    body = (
      <div className="flex flex-col lg:gap-4">
        {/* Cover, logo and name; the cover runs edge to edge on phones. */}
        <section className="bg-fill-muted/60 pb-3 lg:overflow-hidden lg:rounded-[var(--radius-lg)] lg:border lg:border-line lg:bg-surface lg:pb-4">
          <div className="grid h-24 place-items-center bg-fill-muted lg:h-36">
            {s.cover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={cdnUrl(s.cover, 1200)} alt="" className="size-full object-cover" />
            ) : (
              <Icons.photos className="pk-ico size-7 text-ink-muted" aria-hidden />
            )}
          </div>
          <div className="relative z-10 mx-4 mb-3 rounded-lg bg-surface overflow-hidden">
            <div className="flex items-start gap-3 p-3">
              <Avatar name={s.name} src={s.logo} kind="shop" size="xl" className="flex-none border-2 border-surface" />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="truncate text-title text-ink pk-shadow-soft">{s.name}</span>
                <span className="text-body-sm text-ink-muted">{[s.category, s.marketName].filter(Boolean).join(" · ") || "Add your market in settings"}</span>
              </div>
              <Button size="sm" icon={Icons.edit} href="/shop/settings/profile" className="flex-none">
                Edit
              </Button>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 px-4">
            <Stat label="Rating" value={data.rating === null ? "New" : data.rating.toFixed(1)} sub={data.reviews ? `${formatNumber(data.reviews)} review${data.reviews === 1 ? "" : "s"}` : "No reviews yet"} />
            <Stat label="Followers" value={formatNumber(data.followers)} sub=" " href={`/s/${s.id}`} />
            <Stat label="Products" value={formatNumber(data.products)} sub={data.hidden ? `${formatNumber(data.hidden)} hidden` : "All showing"} href="/shop/products" />
          </div>
        </section>

        <ul className="m-0 list-none border-y border-line bg-surface p-0 lg:overflow-hidden lg:rounded-[var(--radius-lg)] lg:border">
          <Row first icon={Icons.shop} title="View my shop" text="See it as buyers do" href={`/s/${s.id}`} />
          <Row icon={Icons.analytics} title="Analytics" text={`${formatMoney(data.salesWeek)} in the last 7 days`} href="/shop/analytics" />
          <Row icon={Icons.salesBook} title="Sales book" text="Every sale, online and walk-in" href="/shop/sales" />
          <Row icon={Icons.smartProducts} title="Smart products" text={data.ideas ? `${data.ideas} ${data.ideas === 1 ? "idea" : "ideas"} for your shop` : "Ideas from your sales and nearby searches"} href="/shop/smart-products" />
          {setupLeft && <Row icon={ListChecks} title="Finish setting up" text={`${data.setup.done} of ${data.setup.total} done`} href="/shop/setup" />}
          <Row icon={ShieldCheck} title="Verification" text={v.text} href="/shop/verify" pill={{ label: v.pill, tone: v.tone }} />
          <Row icon={Icons.settings} title="Shop settings" text="Name, location, hours, payments" href="/shop/settings" />
        </ul>
      </div>
    );
  }

  return (
    <>
      {phoneBar}
      <ShopDesktopBar shop={shop} />
      <ShellColumns className="lg:pt-6">
        <div className="mx-auto flex w-full max-w-[720px] flex-col pb-6 lg:gap-4">
          <div className="hidden items-center justify-between gap-3 lg:flex">
            <h1 className="m-0 text-headline text-ink">My shop</h1>
            {share && (
              <Button icon={Icons.share} onClick={share}>
                Share my shop
              </Button>
            )}
          </div>
          {body}
        </div>
      </ShellColumns>
    </>
  );
}

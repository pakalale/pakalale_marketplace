"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { BarChart3, ChevronDown, MessageCircle, ShieldCheck } from "lucide-react";
import { Button, TopBar } from "@/components/pk";
import { Icons } from "@/components/icons";
import { DesktopBar } from "@/components/discover/shared";
import Logo from "@/components/brand/Logo";
import { useAuthStore } from "@/store/authStore";
import { useHydrated } from "@/hooks/useHydrated";

/**
 * Sell on Pakalale and How it works. Every line here describes what the app
 * does today: pickup orders paid at the stall, a 4-digit pickup code, a
 * 1-hour reply limit, free while Pakalale is new with 30 days' notice of any
 * fee (lib/monetisation.ts).
 */

function Page({ children, header }: { children: ReactNode; header: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      {header}
      <DesktopBar />
      <div className="mx-auto w-full max-w-[1072px] flex-1 px-4 pb-28 pt-4 lg:px-8 lg:pb-12 lg:pt-6">{children}</div>
    </div>
  );
}

function Steps({ items }: { items: { title: string; text: string }[] }) {
  return (
    <ol className="m-0 grid list-none gap-4 p-0 lg:grid-cols-3">
      {items.map((s, i) => (
        <li key={s.title} className="flex gap-4 lg:rounded-[var(--radius-lg)] lg:border lg:border-line lg:bg-surface lg:p-5">
          <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-[#002583] text-label text-white" aria-hidden>
            {i + 1}
          </span>
          <span className="flex flex-col gap-1">
            <span className="text-title-sm text-ink">{s.title}</span>
            <span className="text-body-sm text-ink-muted">{s.text}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function Faq({ q, children, open }: { q: string; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group border-b border-line last:border-b-0">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 text-body font-medium text-ink [&::-webkit-details-marker]:hidden">
        {q}
        <ChevronDown className="h-5 w-5 flex-none text-ink-muted transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="px-4 pb-4 text-body-sm text-ink-muted">{children}</div>
    </details>
  );
}

/* ---------------------------------------------------------------- Sell */

export function SellPage() {
  const mounted = useHydrated();
  const user = useAuthStore((s) => s.user);
  const role = mounted ? user?.role : undefined;

  // Shop owners already have a shop; a buyer account can't open one (yet).
  const cta =
    role === "shop_owner" ? (
      <Button variant="primary" size="lg" href="/shop/my-shop">
        Go to my shop
      </Button>
    ) : (
      <Button variant="primary" size="lg" href="/signup?as=shop">
        Open a free shop
      </Button>
    );

  return (
    <Page
      header={
        <header className="pk-topbar pk-shell-mobile-only">
          <Link href="/" aria-label="Pakalale home" className="flex flex-none items-center">
            <Logo height={28} />
          </Link>
          <span className="flex-1" />
          {mounted && !user && (
            <Link href="/login" className="flex min-h-11 items-center px-3 text-body font-semibold text-ink-brand">
              Sign in
            </Link>
          )}
        </header>
      }
    >
      <section className="-mx-4 -mt-4 bg-[#002583] px-4 py-8 text-white lg:mx-0 lg:mt-0 lg:rounded-[24px] lg:px-12 lg:py-12">
        <h1 className="m-0 max-w-[640px] text-[32px] font-bold leading-[38px] tracking-[-0.01em] lg:text-[44px] lg:leading-[52px]">Sell to your whole market, right from your stall.</h1>
        <p className="mb-6 mt-4 max-w-[560px] text-body-lg text-white/90">Put your products online. Buyers near you order, you get them ready, they collect and pay you.</p>
        <div className="flex flex-wrap gap-3">
          {cta}
          <a href="#how" className="inline-flex min-h-12 items-center rounded-[var(--radius-md)] border border-white/70 px-5 text-body font-semibold text-white hover:bg-white/10">
            How it works
          </a>
        </div>
        {role !== "shop_owner" && <p className="mb-0 mt-4 text-body-sm text-white/80">Free to start. No card needed.</p>}
        {role === "customer" && (
          <p className="mb-0 mt-2 text-body-sm text-white/80">Selling needs a seller account: sign out, then open a shop with a different email.</p>
        )}
      </section>

      <section id="how" className="mt-8 scroll-mt-20">
        <h2 className="mb-4 mt-0 text-title-sm text-ink">How it works</h2>
        <Steps
          items={[
            { title: "Open your shop", text: "Your name, your market and stall, and how buyers can pay you. It takes a few minutes." },
            { title: "Add products", text: "Take a photo, add a price. Services like photo shoots and tailoring work too." },
            { title: "Get orders", text: "Confirm within an hour. Buyers come to your stall, show their 4-digit code and pay you." },
          ]}
        />
      </section>

      <section className="mt-8">
        <h2 className="mb-4 mt-0 text-title-sm text-ink">What you get</h2>
        <ul className="m-0 grid list-none gap-5 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { icon: Icons.ordersShop, title: "Orders in one place", text: "New, ready and collected, with a reminder if you haven't replied." },
            { icon: Icons.promo, title: "Posts and promotions", text: "Show new stock and lower prices in the feed of buyers near you." },
            { icon: Icons.salesBook, title: "A sales book", text: "Every sale, online and walk-in, with cash and mobile money totals." },
            { icon: BarChart3, title: "Simple analytics", text: "Which products sell, and where buyers find you." },
            { icon: MessageCircle, title: "Chat with buyers", text: "Answer questions before they come. Your number stays private." },
            { icon: ShieldCheck, title: "A verified badge", text: "Show buyers you're a real shop at a real market." },
          ].map((f) => (
            <li key={f.title} className="flex gap-3">
              <span className="flex h-10 w-10 flex-none items-center justify-center rounded-[var(--radius-md)] bg-brand-soft text-ink-brand">
                <f.icon className="h-5 w-5" aria-hidden />
              </span>
              <span className="flex flex-col gap-0.5">
                <span className="text-body font-semibold text-ink">{f.title}</span>
                <span className="text-body-sm text-ink-muted">{f.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <section>
          <h2 className="mb-4 mt-0 text-title-sm text-ink">Questions</h2>
          <div className="overflow-hidden rounded-[var(--radius-lg)] border border-line bg-surface">
            <Faq q="Does it cost anything?" open>
              Opening a shop and getting orders is free while Pakalale is new. If that changes, we&apos;ll tell you at least 30 days before, and nothing changes for orders already placed.
            </Faq>
            <Faq q="Do I need a smartphone?">Yes, or a computer. Pakalale runs in the web browser, and you can add it to your home screen like an app.</Faq>
            <Faq q="Who handles the money?">You do. Buyers pay you at your stall, in cash or to your mobile money number. Pakalale doesn&apos;t hold or take any money.</Faq>
            <Faq q="Can I sell services?">Yes. Add a service like a product, with a price, and buyers book it the same way.</Faq>
          </div>
        </section>
        <aside className="hidden flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-6 lg:flex">
          <h2 className="m-0 text-title text-ink">Ready to start?</h2>
          <p className="m-0 text-body text-ink-muted">Opening a shop takes a few minutes. You can add products straight after.</p>
          {role === "shop_owner" ? (
            <Button variant="secondary" size="lg" href="/shop/my-shop" block>
              Go to my shop
            </Button>
          ) : (
            <Button variant="secondary" size="lg" href="/signup?as=shop" block>
              Open a free shop
            </Button>
          )}
        </aside>
      </div>
    </Page>
  );
}

/* --------------------------------------------------------- How it works */

export function HowItWorksPage() {
  const steps = [
    { icon: Icons.search, title: "Find it", text: "Search or scroll the feed. Every product shows its shop, market and price." },
    { icon: Icons.cart, title: "Order it", text: "Add to cart and pick the day you'll collect. Nothing to pay yet." },
    { icon: Icons.notifications, title: "We tell you it's ready", text: "The shop confirms and sets it aside. You get a notification when you can collect." },
    { icon: Icons.cash, title: "Collect and pay", text: "At the stall, tap “I'm at the shop” to get your 4-digit code. Show it, check the item, then pay in cash or mobile money." },
  ];
  return (
    <Page header={<TopBar title="How it works" backHref="/" />}>
      <h1 className="m-0 max-w-[680px] text-headline font-bold text-ink lg:text-[36px] lg:leading-[44px]">Order from the market. Collect when it suits you.</h1>
      <p className="mb-6 mt-3 max-w-[620px] text-body-lg text-ink-muted">Pakalale shows you what shops in your markets have today. You order, they get it ready, you collect and pay.</p>

      <ol className="m-0 grid list-none gap-4 p-0 lg:grid-cols-4">
        {steps.map((s, i) => (
          <li key={s.title} className="flex gap-4 lg:flex-col lg:rounded-[var(--radius-lg)] lg:border lg:border-line lg:bg-surface lg:p-5">
            <span className="flex h-11 w-11 flex-none items-center justify-center rounded-[var(--radius-md)] bg-brand-soft text-ink-brand lg:self-center">
              <s.icon className="h-5 w-5" aria-hidden />
            </span>
            <span className="flex flex-col gap-0.5">
              <span className="text-caption text-ink-muted">Step {i + 1}</span>
              <span className="text-title-sm text-ink">{s.title}</span>
              <span className="text-body-sm text-ink-muted">{s.text}</span>
            </span>
          </li>
        ))}
      </ol>

      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
        <section className="flex flex-col gap-4 rounded-[var(--radius-lg)] border border-line bg-surface p-5">
          <h2 className="m-0 flex items-center gap-2 text-title-sm text-ink">
            <ShieldCheck className="h-5 w-5 text-success" aria-hidden />
            Stay safe
          </h2>
          {[
            { t: "Check before you pay", d: "Look at the item at the stall. If it's not what you ordered, don't pay, and report the order." },
            { t: "Never send money first", d: "Shops on Pakalale don't ask for payment before you collect. If one does, report it." },
            { t: "Look for the blue tick", d: "Verified shops have shown us their NRC and their stall." },
          ].map((x) => (
            <div key={x.t} className="flex flex-col gap-0.5">
              <span className="text-body font-semibold text-ink">{x.t}</span>
              <span className="text-body-sm text-ink-muted">{x.d}</span>
            </div>
          ))}
        </section>
        <section className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-5">
          <h2 className="m-0 text-title-sm text-ink">Sell at a market?</h2>
          <p className="m-0 text-body text-ink-muted">Open a free shop and reach buyers who are already looking.</p>
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" href="/sell">
              Sell on Pakalale
            </Button>
            <Button variant="primary" href="/" className="hidden lg:inline-flex">
              Start shopping
            </Button>
          </div>
        </section>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-[var(--z-nav)] border-t border-line bg-surface px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 lg:hidden">
        <Button variant="primary" size="lg" block href="/">
          Start shopping
        </Button>
      </div>
    </Page>
  );
}

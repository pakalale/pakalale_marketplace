import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { MarketView } from "@/components/discover/MarketView";
import { MARKET_WHERE } from "@/lib/markets";
import { marketSlugs } from "@/lib/marketSlugs";
import { prisma } from "@/lib/prisma";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function loadMarket(key: string) {
  return prisma.location.findFirst({
    where: { ...MARKET_WHERE, OR: [{ slug: { in: marketSlugs(key) } }, ...(UUID.test(key) ? [{ id: key }] : [])] },
    select: { slug: true, name: true, description: true },
  });
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const market = await loadMarket((await params).slug);
  return market ? { title: `${market.name} · Pakalale`, description: market.description || undefined } : { title: "Market · Pakalale" };
}

/** One market: its shops, products and posts. */
export default async function MarketPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const market = await loadMarket(slug);
  if (!market) notFound();
  // Old links used the market's id, or an address it had before.
  if (market.slug !== slug) redirect(`/markets/${market.slug}`);
  return (
    <Suspense>
      <MarketView slug={market.slug} />
    </Suspense>
  );
}

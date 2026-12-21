import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { StorefrontView } from "@/components/discover/StorefrontView";
import { LIVE_SHOP } from "@/lib/discover";
import { prisma } from "@/lib/prisma";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function loadShop(id: string) {
  if (!UUID.test(id)) return null;
  return prisma.shop.findFirst({ where: { id, ...LIVE_SHOP }, select: { id: true, name: true, description: true } });
}

export async function generateMetadata({ params }: { params: Promise<{ shopId: string }> }): Promise<Metadata> {
  const shop = await loadShop((await params).shopId);
  return shop ? { title: `${shop.name} · Pakalale`, description: shop.description || undefined } : { title: "Shop · Pakalale" };
}

/** A shop's storefront, public to everyone: products, posts, reviews and about. */
export default async function StorefrontPage({ params }: { params: Promise<{ shopId: string }> }) {
  const shop = await loadShop((await params).shopId);
  if (!shop) notFound();
  return (
    <Suspense>
      <StorefrontView shopId={shop.id} />
    </Suspense>
  );
}

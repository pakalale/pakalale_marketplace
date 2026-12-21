import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ProductView } from "@/components/product/ProductView";
import { LIVE_SHOP } from "@/lib/discover";
import { formatMoney } from "@/lib/format";
import { prisma } from "@/lib/prisma";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function loadProduct(raw: string) {
  const key = decodeURIComponent(raw).toLowerCase();
  return prisma.product.findFirst({
    where: { ...(UUID.test(key) ? { OR: [{ id: key }, { slug: key }] } : { slug: key }), shop: LIVE_SHOP },
    select: { id: true, slug: true, name: true, description: true, price: true, imagesUrl: true, shop: { select: { name: true } } },
  });
}

/** Shared links show the photo, name, price and shop. */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const product = await loadProduct((await params).slug);
  if (!product) return { title: "Product · Pakalale" };
  const title = `${product.name} · ${formatMoney(Number(product.price))} · ${product.shop.name}`;
  const description = product.description.slice(0, 160);
  const images = product.imagesUrl[0] ? [{ url: product.imagesUrl[0] }] : undefined;
  return {
    title: `${product.name} · Pakalale`,
    description,
    alternates: product.slug ? { canonical: `/p/${product.slug}` } : undefined,
    openGraph: { title, description, images, type: "website" },
    twitter: { card: images ? "summary_large_image" : "summary", title, description },
  };
}

/** A product's own page, public to everyone. */
export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = await loadProduct(slug);
  if (!product) notFound();
  // Links made with the id (old notifications, products listed before
  // slugs) move to the address with the name.
  if (product.slug && product.slug !== slug) redirect(`/p/${product.slug}`);
  return (
    <Suspense>
      <ProductView productKey={product.slug ?? product.id} />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CategoryView } from "@/components/discover/CategoryView";
import { LIVE_SHOP } from "@/lib/discover";
import { prisma } from "@/lib/prisma";

async function loadCategory(slug: string) {
  return prisma.category.findFirst({
    where: { slug, isActive: true },
    select: {
      name: true,
      slug: true,
      parent: { select: { name: true, slug: true, children: { where: { isActive: true }, orderBy: { position: "asc" }, select: { id: true, name: true, slug: true } } } },
      children: { where: { isActive: true }, orderBy: { position: "asc" }, select: { id: true, name: true, slug: true } },
    },
  });
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const category = await loadCategory((await params).slug);
  return { title: category ? `${category.name} · Pakalale` : "Category · Pakalale" };
}

/** A category page, /c/<slug>: subcategory chips, filters and products. */
export default async function CategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const category = await loadCategory((await params).slug);
  if (!category) notFound();
  // A subcategory shows its siblings, so the chips row stays the same as the parent's.
  const top = category.parent ?? { name: category.name, slug: category.slug, children: category.children };
  // Chips that lead to nothing waste a tap (spec §11): only subcategories with
  // something listed, plus the one being viewed so it stays selected.
  const counts = await prisma.product.groupBy({
    by: ["categoryId"],
    where: { isAvailable: true, categoryId: { in: top.children.map((c) => c.id) }, shop: LIVE_SHOP },
    _count: { _all: true },
  });
  const listed = new Set(counts.map((c) => c.categoryId));
  const siblings = top.children.filter((c) => listed.has(c.id) || c.slug === category.slug).map(({ name, slug }) => ({ name, slug }));
  return (
    <Suspense>
      <CategoryView
        name={category.name}
        slug={category.slug}
        top={{ name: top.name, slug: top.slug }}
        siblings={siblings}
      />
    </Suspense>
  );
}

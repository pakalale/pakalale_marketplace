import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CategoryView } from "@/components/discover/CategoryView";
import { prisma } from "@/lib/prisma";

async function loadCategory(slug: string) {
  return prisma.category.findFirst({
    where: { slug, isActive: true },
    select: {
      name: true,
      slug: true,
      parent: { select: { name: true, slug: true, children: { where: { isActive: true }, orderBy: { position: "asc" }, select: { name: true, slug: true } } } },
      children: { where: { isActive: true }, orderBy: { position: "asc" }, select: { name: true, slug: true } },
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
  return (
    <Suspense>
      <CategoryView
        name={category.name}
        slug={category.slug}
        top={{ name: top.name, slug: top.slug }}
        siblings={top.children}
      />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LegalView } from "@/components/info/HelpPages";
import { LEGAL_PAGES, legalPage, publishedLegal } from "@/lib/legalPages";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const page = legalPage((await params).slug);
  return { title: page ? `${page.title} · Pakalale` : "Policies · Pakalale" };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const page = legalPage((await params).slug);
  if (!page) notFound();
  const published = await publishedLegal(page.slug);
  return <LegalView page={page} published={published} all={LEGAL_PAGES.map((p) => ({ slug: p.slug, navLabel: p.navLabel }))} />;
}

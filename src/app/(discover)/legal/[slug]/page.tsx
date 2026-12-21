import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LegalView } from "@/components/info/HelpPages";
import { LEGAL_PAGES, legalPage, publishedLegal } from "@/lib/legalPages";

// Only the known policies exist (others get a real 404); a published version
// from the content editor shows within 5 minutes.
export const dynamicParams = false;
export const revalidate = 300;
export function generateStaticParams() {
  return LEGAL_PAGES.map((p) => ({ slug: p.slug }));
}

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

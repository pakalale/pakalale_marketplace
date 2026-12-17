import type { Metadata } from "next";
import { HelpArticleView } from "@/components/info/HelpPages";
import { articleBySlug } from "@/lib/helpArticles";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const article = articleBySlug((await params).slug);
  return { title: article ? `${article.title} · Pakalale Help` : "Help · Pakalale" };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <HelpArticleView slug={(await params).slug} />;
}

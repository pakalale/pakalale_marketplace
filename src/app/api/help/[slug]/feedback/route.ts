import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { articleBySlug } from "@/lib/helpArticles";

/** "Did this help?" Counted on the article's content page row (made on the first answer). */
export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const article = articleBySlug(slug);
  if (!article) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { helpful } = await request.json().catch(() => ({}));
  if (typeof helpful !== "boolean") return NextResponse.json({ error: "Answer yes or no" }, { status: 400 });
  try {
    await prisma.contentPage.upsert({
      where: { slug: `help/${slug}` },
      create: { slug: `help/${slug}`, title: article.title, kind: "Help", helpfulYes: helpful ? 1 : 0, helpfulNo: helpful ? 0 : 1 },
      update: helpful ? { helpfulYes: { increment: 1 } } : { helpfulNo: { increment: 1 } },
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Help feedback error:", error);
    return NextResponse.json({ error: "That didn't save" }, { status: 500 });
  }
}

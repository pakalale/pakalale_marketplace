import type { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { adminJson, logAdminAction } from "@/lib/adminRoute";
import { contentPage, InsightError, saveContent } from "@/lib/adminInsights";
import type { LegalSlug } from "@/lib/legalPages";

const SLUGS: LegalSlug[] = ["returns", "terms", "privacy"];

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return adminJson(request, "catalogue:read", async () => {
    const s = SLUGS.find((x) => x === slug);
    if (!s) throw new InsightError("Page not found", 404);
    return contentPage(s);
  }, "Admin content page");
}

/** { title, summary[], body, changeNote, publish } — publishing replaces what buyers see. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return adminJson(request, "catalogue:write", async (admin) => {
    const s = SLUGS.find((x) => x === slug);
    if (!s) throw new InsightError("Page not found", 404);
    const body = await request.json().catch(() => ({}));
    const result = await saveContent(s, body, admin.id);
    if (result.published) revalidatePath(`/legal/${s}`);
    await logAdminAction({ admin, action: result.published ? "content.publish" : "content.draft", targetType: "settings", targetLabel: `${result.title}, version ${result.version}`, details: { changeNote: body.changeNote } });
    return result.page;
  }, "Admin content save");
}

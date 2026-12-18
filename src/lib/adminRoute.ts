import { NextResponse, type NextRequest } from "next/server";
import { logAdminAction, requireAdmin, type AdminPermission } from "@/lib/adminAuth";
import { CatalogueError } from "@/lib/adminCatalogue";
import { InsightError } from "@/lib/adminInsights";

type Admin = Exclude<Awaited<ReturnType<typeof requireAdmin>>["admin"], null>;

/** One shape for the admin catalogue routes: permission, errors, no caching. */
export async function adminJson(request: NextRequest, permission: AdminPermission, run: (admin: Admin) => Promise<unknown>, label: string) {
  const auth = await requireAdmin(request, permission);
  if (auth.response) return auth.response;
  try {
    return NextResponse.json(await run(auth.admin), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof CatalogueError || error instanceof InsightError) return NextResponse.json({ error: error.message, field: error.field }, { status: error.status });
    console.error(`${label} error:`, error);
    return NextResponse.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
}

export { logAdminAction };

import type { NextRequest } from "next/server";
import { adminJson, logAdminAction } from "@/lib/adminRoute";
import { addCategory, categoriesAdmin, CatalogueError, moveCategory, saveCategory } from "@/lib/adminCatalogue";

export function GET(request: NextRequest) {
  return adminJson(request, "catalogue:read", () => categoriesAdmin(), "Admin categories");
}

/** { action: "add", name } | { action: "save", id, name, active, searchWords, children } | { action: "move", id, direction } */
export function POST(request: NextRequest) {
  return adminJson(request, "catalogue:write", async (admin) => {
    const body = await request.json().catch(() => ({}));
    const id = typeof body.id === "string" ? body.id : "";
    let result;
    if (body.action === "add") result = await addCategory(body);
    else if (body.action === "save" && id) result = await saveCategory(id, body);
    else if (body.action === "move" && id) return moveCategory(id, body.direction === "down" ? "down" : "up");
    else throw new CatalogueError("Unknown action");
    await logAdminAction({ admin, action: `category.${body.action}`, targetType: "settings", targetId: id || undefined, targetLabel: String(body.name ?? "") });
    return result;
  }, "Admin category save");
}

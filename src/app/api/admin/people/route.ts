import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { peopleList, type PeopleFilter } from "@/lib/adminPeople";

const FILTERS: PeopleFilter[] = ["everyone", "buyers", "owners", "admins", "suspended"];

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request, "users:read");
  if (auth.response) return auth.response;
  const p = request.nextUrl.searchParams;
  const filter = FILTERS.find((f) => f === p.get("filter")) ?? "everyone";
  const page = Math.max(1, Number.parseInt(p.get("page") ?? "1", 10) || 1);
  try {
    return NextResponse.json(await peopleList(filter, (p.get("q") ?? "").slice(0, 80), page), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Admin people error:", error);
    return NextResponse.json({ error: "Could not load people" }, { status: 500 });
  }
}

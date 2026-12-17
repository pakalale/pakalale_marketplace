import { NextResponse, type NextRequest } from "next/server";
import { exportData } from "@/lib/account";
import { withUser } from "@/lib/accountRoute";

export function GET(request: NextRequest) {
  return withUser(request, async (id) => {
    const data = await exportData(id);
    const day = new Date().toISOString().slice(0, 10);
    return new NextResponse(JSON.stringify(data, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="pakalale-my-data-${day}.json"`,
        "Cache-Control": "private, no-store",
      },
    });
  }, "Data export");
}

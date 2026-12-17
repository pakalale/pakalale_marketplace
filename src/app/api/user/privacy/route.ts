import type { NextRequest } from "next/server";
import { AccountError, setShowMarket } from "@/lib/account";
import { withUser } from "@/lib/accountRoute";

export function PUT(request: NextRequest) {
  return withUser(request, async (id) => {
    const { showMarketOnProfile } = await request.json().catch(() => ({}));
    if (typeof showMarketOnProfile !== "boolean") throw new AccountError("Unknown setting");
    await setShowMarket(id, showMarketOnProfile);
    return { showMarketOnProfile };
  }, "Privacy setting");
}

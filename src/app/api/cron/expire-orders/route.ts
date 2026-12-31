import { NextRequest, NextResponse } from "next/server";
import { refuseCron } from "@/lib/cronAuth";
import { expireUnconfirmed } from "@/lib/orderFlow";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Vercel Cron calls this every few minutes on production (vercel.json), so an
 * order nobody replied to is cancelled and the buyer told even when nobody
 * opens their orders. Reading orders still cancels overdue ones too, which
 * keeps previews and local runs right without cron.
 */
export async function GET(request: NextRequest) {
  const refused = refuseCron(request);
  if (refused) return refused;

  // expireUnconfirmed handles 50 at a time; a few rounds clear any backlog
  // without running past the function's time limit.
  let cancelled = 0;
  for (let round = 0; round < 5; round += 1) {
    const n = await expireUnconfirmed();
    cancelled += n;
    if (n < 50) break;
  }
  return NextResponse.json({ cancelled });
}

import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { expireUnconfirmed } from "@/lib/orderFlow";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Vercel Cron calls this every few minutes on production (vercel.json), so an
 * order nobody replied to is cancelled and the buyer told even when nobody
 * opens their orders. Reading orders still cancels overdue ones too, which
 * keeps previews and local runs right without cron.
 *
 * Vercel sends `Authorization: Bearer <CRON_SECRET>` when that variable is
 * set on the project. Without it the route refuses everyone, so nobody can
 * call it from outside.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "Cron is not set up", code: "CRON_DISABLED" }, { status: 503 });

  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) {
    return NextResponse.json({ error: "Not allowed", code: "FORBIDDEN" }, { status: 401 });
  }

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

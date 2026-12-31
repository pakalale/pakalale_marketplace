import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Lets a scheduled job in, or returns the refusal to send. Vercel sends
 * `Authorization: Bearer <CRON_SECRET>` when that variable is set on the
 * project. Without it every job refuses everyone, so nobody can call one from
 * outside.
 */
export function refuseCron(request: NextRequest): NextResponse | null {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "Cron is not set up", code: "CRON_DISABLED" }, { status: 503 });
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) {
    return NextResponse.json({ error: "Not allowed", code: "FORBIDDEN" }, { status: 401 });
  }
  return null;
}

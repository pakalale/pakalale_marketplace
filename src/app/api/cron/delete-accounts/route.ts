import { NextResponse, type NextRequest } from "next/server";
import { finishDueDeletions } from "@/lib/accountDeletion";
import { refuseCron } from "@/lib/cronAuth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Vercel Cron calls this once a day (vercel.json): accounts whose 30 days are over are erased. */
export async function GET(request: NextRequest) {
  const refused = refuseCron(request);
  if (refused) return refused;
  const result = await finishDueDeletions();
  return NextResponse.json(result, { status: result.failed ? 500 : 200 });
}

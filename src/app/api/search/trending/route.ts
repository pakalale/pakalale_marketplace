import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCached, setCache } from "@/lib/cache";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const requestedLimit = Number.parseInt(searchParams.get("limit") || "10", 10);
    const requestedDays = Number.parseInt(searchParams.get("days") || "7", 10);
    const limit = Number.isFinite(requestedLimit) ? Math.min(50, Math.max(1, requestedLimit)) : 10;
    const days = Number.isFinite(requestedDays) ? Math.min(90, Math.max(1, requestedDays)) : 7;

    const cacheKey = `trending:${limit}:${days}`;
    const cached = getCached(cacheKey);
    if (cached) return NextResponse.json(cached);

    // Trending searches (spec 11): only searches that found something, at
    // least 3 letters, made up of letters (not "aaaa" or a phone number), and
    // ranked by how many different people searched, so one person repeating
    // a word can't make it trend.
    const trending = await prisma.$queryRaw<Array<{ query: string; count: bigint; lastSearched: Date }>>`
      SELECT LOWER(TRIM("query")) AS query,
             COUNT(DISTINCT "user_id") AS count,
             MAX("timestamp") AS "lastSearched"
      FROM "search_history"
      WHERE "timestamp" >= NOW() - (${days} * INTERVAL '1 day')
        AND "result_count" > 0
        AND LENGTH(TRIM("query")) >= 3
        AND TRIM("query") ~* '[a-z]{3}'
        AND TRIM("query") !~* '^(.)\\1+$'
      GROUP BY LOWER(TRIM("query"))
      ORDER BY count DESC, "lastSearched" DESC
      LIMIT ${limit * 2}
    `;
    // A half-typed word ("came" while typing "cameras") is dropped when the
    // full word is trending too.
    const words = trending.map((t) => t.query);
    const whole = trending.filter((t) => !words.some((w) => w !== t.query && w.startsWith(t.query))).slice(0, limit);

    const result = {
      trending: whole.map((t) => ({
        query: t.query,
        count: Number(t.count),
        lastSearched: t.lastSearched,
      })),
    };
    setCache(cacheKey, result, 30_000); // 30s cache
    return NextResponse.json(result);
  } catch (error) {
    console.error("Trending GET error:", error);
    return NextResponse.json({ error: "Failed to fetch trending searches" }, { status: 500 });
  }
}

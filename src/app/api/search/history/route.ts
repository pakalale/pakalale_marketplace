import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { getCached, setCache, invalidateCache } from "@/lib/cache";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    const { searchParams } = new URL(request.url);
    const userId = session.id;
    const requestedLimit = Number.parseInt(searchParams.get("limit") || "20", 10);
    const limit = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 20;

    const cacheKey = `searchhistory:${userId}:${limit}`;
    const cached = getCached(cacheKey);
    if (cached) return NextResponse.json(cached);

    const history = await prisma.searchHistory.findMany({
      where: { userId },
      orderBy: { timestamp: "desc" },
      take: limit,
      include: { location: { select: { slug: true } } },
    });

    const result = {
      history: history.map((h) => ({
        id: h.id,
        query: h.query,
        resultCount: h.resultCount,
        locationId: h.location?.slug || h.locationId,
        timestamp: h.timestamp,
      })),
    };
    setCache(cacheKey, result, 30_000); // 30s cache
    return NextResponse.json(result);
  } catch (error) {
    console.error("Search History GET error:", error);
    return NextResponse.json({ error: "Failed to fetch search history" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    const body = await request.json();
    const { userId, query, resultCount, locationId } = body;

    if (userId && userId !== session.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (typeof query !== "string" || !query.trim()) {
      return NextResponse.json({ error: "userId and query are required" }, { status: 400 });
    }

    const location = typeof locationId === "string"
      ? await prisma.location.findFirst({
          where: { OR: [{ slug: locationId }, ...(UUID_PATTERN.test(locationId) ? [{ id: locationId }] : [])] },
          select: { id: true },
        })
      : null;
    const record = await prisma.searchHistory.create({
      data: {
        userId: session.id,
        query: query.trim(),
        resultCount: Number.isInteger(resultCount) && resultCount >= 0 ? resultCount : 0,
        locationId: location?.id,
      },
    });

    invalidateCache(`searchhistory:${session.id}`);
    invalidateCache("trending:");

    return NextResponse.json({ id: record.id }, { status: 201 });
  } catch (error) {
    console.error("Search History POST error:", error);
    return NextResponse.json({ error: "Failed to record search" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");

    if (userId && userId !== session.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    // ?query= removes one recent search (the x on its row); without it, all of them.
    const query = searchParams.get("query")?.trim();
    await prisma.searchHistory.deleteMany({
      where: { userId: session.id, ...(query ? { query: { equals: query, mode: "insensitive" } } : {}) },
    });
    invalidateCache(`searchhistory:${session.id}`);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Search History DELETE error:", error);
    return NextResponse.json({ error: "Failed to clear search history" }, { status: 500 });
  }
}

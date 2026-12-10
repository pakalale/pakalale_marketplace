import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { recordShopActivityEvent, ACTIVITY_EVENT_TYPES, ACTIVITY_SOURCES } from "@/lib/shopActivity";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

// Simple in-memory rate limit: 30 submissions per minute per client.
const recentSubmissions = new Map<string, number[]>();
const RATE_LIMIT = 30;
const WINDOW_MS = 60_000;

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const stamps = (recentSubmissions.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (stamps.length >= RATE_LIMIT) return true;
  stamps.push(now);
  recentSubmissions.set(key, stamps);
  return false;
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    const eventType = typeof body.eventType === "string" ? body.eventType : "";
    const source = typeof body.source === "string" ? body.source : "";
    if (!(eventType in ACTIVITY_EVENT_TYPES)) {
      return NextResponse.json({ error: "Unknown event type" }, { status: 400 });
    }
    if (!(source in ACTIVITY_SOURCES)) {
      return NextResponse.json({ error: "Unknown source" }, { status: 400 });
    }
    if (!isUuid(body.shopId) && !isUuid(body.productId)) {
      return NextResponse.json({ error: "shopId or productId is required" }, { status: 400 });
    }
    if (body.idempotencyKey !== undefined && typeof body.idempotencyKey !== "string") {
      return NextResponse.json({ error: "idempotencyKey must be a string" }, { status: 400 });
    }
    if (body.anonymousSessionId !== undefined && typeof body.anonymousSessionId !== "string") {
      return NextResponse.json({ error: "anonymousSessionId must be a string" }, { status: 400 });
    }
    const rateLimitKey = session?.id || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anonymous";
    if (isRateLimited(rateLimitKey)) {
      return NextResponse.json({ error: "Too many tracking requests. Please slow down." }, { status: 429 });
    }

    const input = {
      eventType,
      shopId: typeof body.shopId === "string" ? body.shopId : undefined,
      productId: typeof body.productId === "string" ? body.productId : undefined,
      customerId: session?.id,
      anonymousSessionId: typeof body.anonymousSessionId === "string" ? body.anonymousSessionId : undefined,
      source,
      metadata: body.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata) ? body.metadata : undefined,
      idempotencyKey: typeof body.idempotencyKey === "string" ? body.idempotencyKey : undefined,
    };
    const result = await recordShopActivityEvent(input);
    if (!result.ok) {
      if ("duplicate" in result) return NextResponse.json({ success: true, duplicate: true });
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json({ success: true, event: { id: result.event.id } });
  } catch (error) {
    console.error("Shop activity ingestion error:", error);
    return NextResponse.json({ error: "Failed to record activity" }, { status: 500 });
  }
}

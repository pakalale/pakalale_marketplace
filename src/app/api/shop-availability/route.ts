import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { recordShopActivityEvent } from "@/lib/shopActivity";
import { ShopInterestStatus } from "@prisma/client";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

/**
 * "Notify Me When Available" opt-in.
 * - POST creates (or re-activates) a request for a shop, optionally for a
 *   specific product. Explicit confirmation (`notify: true`) is required.
 * - GET lists the current customer's requests.
 * - DELETE withdraws a request.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid body" }, { status: 400 });
    if (body.notify !== true) {
      return NextResponse.json({ error: "Explicit confirmation is required to request availability notification" }, { status: 400 });
    }
    const shopId = typeof body.shopId === "string" ? body.shopId : "";
    const productId = typeof body.productId === "string" ? body.productId : "";
    if (!isUuid(shopId)) return NextResponse.json({ error: "Valid shopId is required" }, { status: 400 });
    if (productId && !isUuid(productId)) return NextResponse.json({ error: "Invalid productId" }, { status: 400 });
    const shop = await prisma.shop.findUnique({ where: { id: shopId }, select: { id: true } });
    if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    if (productId) {
      const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true, shopId: true } });
      if (!product || product.shopId !== shopId) return NextResponse.json({ error: "Product does not belong to this shop" }, { status: 400 });
    }

    const existing = await prisma.shopInterest.findUnique({
      where: { shopId_customerId: { shopId, customerId: session.id } },
    });
    // Create the request, or (re-)activate an existing/withdrawn request.
    if (!existing) {
      const interest = await prisma.shopInterest.create({
        data: { shopId, productId: productId || null, customerId: session.id, status: ShopInterestStatus.Active },
      });
      await recordShopActivityEvent({
        eventType: "availability_request",
        shopId,
        productId: productId || undefined,
        customerId: session.id,
        source: "other",
      });
      return NextResponse.json({ success: true, interest });
    }
    await prisma.shopInterest.update({
      where: { id: existing.id },
      data: {
        status: ShopInterestStatus.Active,
        productId: productId || existing.productId,
        requestedAt: new Date(),
        withdrawnAt: null,
        notifiedAt: null,
      },
    });
    await recordShopActivityEvent({
      eventType: "availability_request",
      shopId,
      productId: productId || undefined,
      customerId: session.id,
      source: "other",
    });
    return NextResponse.json({ success: true, interest: existing, duplicate: true });
  } catch (error) {
    console.error("Availability request POST error:", error);
    return NextResponse.json({ error: "Failed to record availability request" }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    const interests = await prisma.shopInterest.findMany({
      where: { customerId: session.id },
      orderBy: { requestedAt: "desc" },
    });
    return NextResponse.json({
      interests: interests.map((interest) => ({
        id: interest.id,
        shopId: interest.shopId,
        productId: interest.productId,
        status: interest.status,
        requestedAt: interest.requestedAt,
        withdrawnAt: interest.withdrawnAt,
        notifiedAt: interest.notifiedAt,
      })),
    });
  } catch (error) {
    console.error("Availability request GET error:", error);
    return NextResponse.json({ error: "Failed to load availability requests" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid body" }, { status: 400 });
    let interest: Awaited<ReturnType<typeof prisma.shopInterest.findUnique>> = null;
    let found = false;
    if (isUuid(body.id)) {
      interest = await prisma.shopInterest.findUnique({ where: { id: body.id } });
      found = !!interest && interest.customerId === session.id;
    } else if (isUuid(body.shopId)) {
      interest = await prisma.shopInterest.findFirst({ where: { shopId: body.shopId, customerId: session.id } });
      found = !!interest;
    }
    if (!found || !interest) return NextResponse.json({ error: "Request not found" }, { status: 404 });
    if (interest.status !== ShopInterestStatus.Active) {
      return NextResponse.json({ success: true, alreadyWithdrawn: true });
    }
    await prisma.shopInterest.update({
      where: { id: interest.id },
      data: { status: ShopInterestStatus.Withdrawn, withdrawnAt: new Date() },
    });
    return NextResponse.json({ success: true, withdrawn: true });
  } catch (error) {
    console.error("Availability request DELETE error:", error);
    return NextResponse.json({ error: "Failed to withdraw request" }, { status: 500 });
  }
}

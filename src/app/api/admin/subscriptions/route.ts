import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdmin(request, "revenue:read");
    if (auth.response) return auth.response;
    const subscriptions = await prisma.shopSubscription.findMany({
      include: {
        shop: { select: { id: true, name: true, ownerId: true } },
        payments: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({
      subscriptions: subscriptions.map((subscription) => ({
        id: subscription.id,
        shopId: subscription.shopId,
        shop: { id: subscription.shop.id, name: subscription.shop.name },
        status: subscription.status,
        startedAt: subscription.startedAt,
        expiresAt: subscription.expiresAt,
        nextPaymentAt: subscription.nextPaymentAt,
        payments: subscription.payments.map((payment) => ({
          idempotencyKey: payment.idempotencyKey,
          status: payment.status,
          amount: payment.amount ? Number(payment.amount) : 0,
          paidAt: payment.paidAt,
          transactionReference: payment.transactionReference,
        })),
      })),
    });
  } catch (error) {
    console.error("Admin subscriptions GET error:", error);
    return NextResponse.json({ error: "Failed to load shop subscriptions" }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createNotification } from "@/lib/notifications";
import { getRevenueConfiguration } from "@/lib/monetisation";
import { notifyShopInterestCustomers } from "@/lib/shopInterest";
import { RevenueTransactionStatus, RevenueTransactionType, SubscriptionStatus, SubscriptionPaymentStatus } from "@prisma/client";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Confirms a subscription payment. This endpoint is the verified
 * payment record for the shop rental: it must only be called from the
 * payment provider's verified webhook. Repeating the same idempotency
 * key is a no-op, so payment processing is idempotent.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey : "";
    const shopId = typeof body.shopId === "string" ? body.shopId : "";
    if (!idempotencyKey || !shopId || !UUID_PATTERN.test(shopId)) {
      return NextResponse.json({ error: "idempotencyKey and a valid shopId are required" }, { status: 400 });
    }

    const existingPayment = await prisma.subscriptionPayment.findUnique({ where: { idempotencyKey } });
    if (existingPayment) {
      if (existingPayment.status !== SubscriptionPaymentStatus.Paid) {
        return NextResponse.json({ error: "Payment was already processed with a different status" }, { status: 409 });
      }
      return NextResponse.json({ success: true, idempotent: true, payment: existingPayment });
    }

    const shop = await prisma.shop.findUnique({ where: { id: shopId }, select: { id: true, name: true, ownerId: true } });
    if (!shop) {
      return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    }
    const subscription = await prisma.shopSubscription.findUnique({ where: { shopId } });
    if (!subscription) {
      return NextResponse.json({ error: "Shop subscription not found. The shop must have an active subscription record." }, { status: 404 });
    }

    const config = await getRevenueConfiguration();
    const amount = typeof body.amount === "number" && Number.isFinite(body.amount) && body.amount >= 0
      ? body.amount
      : config.rentalPrice;
    const transactionReference = typeof body.transactionReference === "string" && body.transactionReference ? body.transactionReference : idempotencyKey;

    const now = new Date();
    const payment = await prisma.subscriptionPayment.create({
      data: {
        subscriptionId: subscription.id,
        idempotencyKey,
        status: SubscriptionPaymentStatus.Paid,
        amount,
        paidAt: now,
        transactionReference,
      },
    });

    const periodDays = config.rentalBillingPeriodDays;
    const newExpiresAt = new Date(now.getTime() + periodDays * MS_PER_DAY);
    await prisma.shopSubscription.update({
      where: { id: subscription.id },
      data: {
        status: SubscriptionStatus.Active,
        expiresAt: newExpiresAt,
        nextPaymentAt: newExpiresAt,
      },
    });

    // The shop is trading again: notify customers who opted in to be
    // notified when the shop (or a requested product) becomes available.
    await notifyShopInterestCustomers(shopId);

    await prisma.revenueTransaction.create({
      data: {
        type: RevenueTransactionType.RentalPayment,
        status: RevenueTransactionStatus.Completed,
        amount,
        reference: transactionReference,
        relatedId: shopId,
        metadata: { subscriptionId: subscription.id, idempotencyKey },
      },
    });

    await createNotification({
      userId: shop.ownerId,
      type: "system",
      title: "Shop Subscription Reactivated",
      message: `${shop.name} has an active shop rental subscription. The rental fee of ${amount} has been collected.`,
      actionUrl: "/shop/settings",
      relatedId: shop.id,
    });

    return NextResponse.json({
      success: true,
      payment,
      subscription: {
        status: SubscriptionStatus.Active,
        expiresAt: newExpiresAt,
      },
    });
  } catch (error) {
    console.error("Subscription verify error:", error);
    return NextResponse.json({ error: "Failed to verify subscription payment" }, { status: 500 });
  }
}

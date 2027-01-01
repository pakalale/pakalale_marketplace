import { NextRequest, NextResponse } from "next/server";
import { UUID } from "@/lib/checkout";
import { ORDER_REPORTED_TITLE, createBulkNotifications, createNotification } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { shortOrderId } from "@/lib/format";
import { getSessionUser } from "@/lib/session";

/** The reasons the Report a problem screen offers; the screen has the words. */
const ORDER_REPORT_REASONS = ["shop_closed", "item_different", "price_higher", "order_missing", "other"] as const;
const MAX_PHOTOS = 4;
const CLOUDINARY = /^https:\/\/res\.cloudinary\.com\//;

/** One working day from now, skipping Saturday and Sunday (Lusaka has no DST, UTC+2). */
function nextWorkingDay(now: Date) {
  const due = new Date(now.getTime() + 86_400_000);
  const day = () => new Date(due.getTime() + 2 * 3_600_000).getUTCDay();
  while (day() === 0 || day() === 6) due.setTime(due.getTime() + 86_400_000);
  return due;
}

/**
 * The buyer reports a problem with an order. It lands in the admins' queue
 * with a reply due in one working day, and the shop is told, as the screen
 * promises. One open report per order: a second would only split the thread.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  const user = await getSessionUser(request);
  if (!user) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
  const { orderId } = await params;
  if (!UUID.test(orderId)) return NextResponse.json({ error: "Order not found", code: "NOT_FOUND" }, { status: 404 });
  const body = await request.json().catch(() => null);
  const reason = typeof body?.reason === "string" ? body.reason : "";
  if (!(ORDER_REPORT_REASONS as readonly string[]).includes(reason)) {
    return NextResponse.json({ error: "Choose what went wrong", code: "REASON_REQUIRED" }, { status: 400 });
  }
  const details = typeof body?.details === "string" ? body.details.trim().slice(0, 2000) : "";
  if (reason === "other" && !details) {
    return NextResponse.json({ error: "Tell us what went wrong", code: "DETAILS_REQUIRED" }, { status: 400 });
  }
  const photos: string[] = Array.isArray(body?.photos)
    ? body.photos.filter((p: unknown): p is string => typeof p === "string" && CLOUDINARY.test(p)).slice(0, MAX_PHOTOS)
    : [];

  try {
    const order = await prisma.order.findFirst({
      where: { id: orderId, customerId: user.id },
      select: { id: true, shopId: true, shop: { select: { ownerId: true, name: true } } },
    });
    if (!order) return NextResponse.json({ error: "Order not found", code: "NOT_FOUND" }, { status: 404 });
    const open = await prisma.report.findFirst({ where: { orderId, reporterId: user.id, status: "Open" }, select: { id: true } });
    if (open) return NextResponse.json({ error: "You already reported this order. We'll reply soon.", code: "ALREADY_REPORTED", reportId: open.id }, { status: 409 });

    const now = new Date();
    const report = await prisma.report.create({
      data: {
        kind: "Report",
        reporterId: user.id,
        targetType: "Order",
        targetId: order.id,
        orderId: order.id,
        shopId: order.shopId,
        reason,
        details: details || null,
        photos,
        replyDueAt: nextWorkingDay(now),
      },
      select: { id: true, createdAt: true },
    });

    // The same number the buyer and shop see everywhere else (#D18026).
    const shortId = shortOrderId(order.id).slice(1);
    const admins = await prisma.user.findMany({ where: { role: "Admin", status: "Active" }, select: { id: true } });
    await Promise.allSettled([
      createNotification({
        userId: order.shop.ownerId,
        type: "order",
        title: ORDER_REPORTED_TITLE,
        message: `Order #${shortId} was reported. We'll look into it and may contact you.`,
        actionUrl: `/shop/orders/${order.id}`,
        relatedId: order.id,
      }),
      createBulkNotifications(admins.map((a) => a.id).filter((id) => id !== user.id), {
        type: "system",
        title: "New order report",
        message: `Order #${shortId} at ${order.shop.name} was reported.`,
        actionUrl: `/admin/reports?id=${report.id}`,
        relatedId: report.id,
        pushMessage: false,
      }),
    ]);

    return NextResponse.json({ report: { id: report.id, createdAt: report.createdAt.toISOString() } }, { status: 201 });
  } catch (error) {
    console.error("Order report error:", error);
    return NextResponse.json({ error: "Failed to send the report" }, { status: 500 });
  }
}

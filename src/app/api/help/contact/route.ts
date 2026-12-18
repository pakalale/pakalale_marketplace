import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { createBulkNotifications } from "@/lib/notifications";
import { shortOrderId } from "@/lib/format";

/** What the Contact us form offers; the page has the words. */
const CONTACT_TOPICS = ["order", "shop", "account", "selling", "other"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLOUDINARY = /^https:\/\/res\.cloudinary\.com\//;

/** The signed-in person's recent orders, for "Which order?". */
export async function GET(request: NextRequest) {
  const user = await getSessionUser(request);
  if (!user) return NextResponse.json({ error: "Sign in first", code: "AUTH_REQUIRED" }, { status: 401 });
  const orders = await prisma.order.findMany({
    where: { customerId: user.id },
    orderBy: { createdAt: "desc" },
    take: 15,
    select: { id: true, createdAt: true, shop: { select: { name: true } } },
  });
  return NextResponse.json({ orders: orders.map((o) => ({ id: o.id, label: `${shortOrderId(o.id)} · ${o.shop.name}` })) });
}

/**
 * A message to the Pakalale team. It joins the same queue as order reports
 * (reports, reason "contact_<topic>", about the sender), so admins answer it
 * where they answer everything else.
 */
export async function POST(request: NextRequest) {
  const user = await getSessionUser(request);
  if (!user) return NextResponse.json({ error: "Sign in first", code: "AUTH_REQUIRED" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const topic = CONTACT_TOPICS.find((t) => t === body?.topic);
  if (!topic) return NextResponse.json({ error: "Choose what it's about", field: "topic" }, { status: 400 });
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (message.length < 10) return NextResponse.json({ error: "Tell us a little more (10 letters at least)", field: "message" }, { status: 400 });
  if (message.length > 2000) return NextResponse.json({ error: "Keep it under 2,000 letters", field: "message" }, { status: 400 });
  const photo = typeof body?.photo === "string" && CLOUDINARY.test(body.photo) ? body.photo : null;

  try {
    let order: { id: string; shopId: string; shop: { name: string } } | null = null;
    if (typeof body?.orderId === "string" && body.orderId) {
      if (!UUID.test(body.orderId)) return NextResponse.json({ error: "Pick an order from the list", field: "order" }, { status: 400 });
      order = await prisma.order.findFirst({ where: { id: body.orderId, customerId: user.id }, select: { id: true, shopId: true, shop: { select: { name: true } } } });
      if (!order) return NextResponse.json({ error: "Pick an order from the list", field: "order" }, { status: 400 });
    }
    // A flood of messages would bury everyone else's.
    const today = await prisma.report.count({ where: { reporterId: user.id, reason: { startsWith: "contact_" }, createdAt: { gt: new Date(Date.now() - 86_400_000) } } });
    if (today >= 5) return NextResponse.json({ error: "You've sent 5 messages today. We'll reply to those first." }, { status: 429 });

    const report = await prisma.report.create({
      data: {
        kind: "Report",
        reporterId: user.id,
        targetType: order ? "Order" : "User",
        targetId: order ? order.id : user.id,
        orderId: order?.id ?? null,
        shopId: order?.shopId ?? null,
        reason: `contact_${topic}`,
        details: message,
        photos: photo ? [photo] : [],
      },
      select: { id: true },
    });
    const admins = await prisma.user.findMany({ where: { role: "Admin", status: "Active" }, select: { id: true } });
    await createBulkNotifications(admins.map((a) => a.id).filter((id) => id !== user.id), {
      type: "system",
      title: "New message to Pakalale Help",
      message: order ? `About order ${shortOrderId(order.id)} at ${order.shop.name}.` : "From the Contact us form.",
      actionUrl: `/admin/reports?id=${report.id}`,
      relatedId: report.id,
      pushMessage: false,
    });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    console.error("Contact message error:", error);
    return NextResponse.json({ error: "Your message didn't send. Try again." }, { status: 500 });
  }
}

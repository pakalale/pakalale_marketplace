import { NextRequest, NextResponse } from "next/server";
import { invalidateCache } from "@/lib/cache";
import { CartChangedError, CollectDayError, checkCart, placeOrders, readCartLines, type PaymentChoice } from "@/lib/checkout";
import { formatMoney, plural, shortOrderId } from "@/lib/format";
import { createNotification } from "@/lib/notifications";
import { hourStartsLater, timeAndDay } from "@/lib/replyLimit";
import { emitOrderStatusChanged } from "@/lib/orderRealtime";
import { toE164 } from "@/lib/phone";
import { getSessionUser } from "@/lib/session";

const PAYMENTS: PaymentChoice[] = ["cash", "mobile_money"];
const PAY_WORDS: Record<PaymentChoice, string> = { cash: "cash", mobile_money: "mobile money" };

/**
 * Place the cart: one order per shop, collected at the shop and paid there
 * (cash or the shop's mobile money number). Every line carries the price the
 * buyer saw; if anything changed since, nothing is placed and the answer
 * holds the cart as it is now (409 CART_CHANGED).
 */
export async function POST(request: NextRequest) {
  const user = await getSessionUser(request);
  if (!user) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
  if (user.role !== "customer") return NextResponse.json({ error: "Only customer accounts can place orders", code: "FORBIDDEN" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const lines = readCartLines(body?.lines);
  try {
    const prices: unknown[] = Array.isArray(body?.lines) ? body.lines.map((l: { price?: unknown }) => l?.price) : [];
    if (!lines || prices.some((p) => typeof p !== "number" || !Number.isFinite(p) || p < 0)) {
      return NextResponse.json({ error: "Invalid cart", code: "INVALID_CART" }, { status: 400 });
    }
    const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ").slice(0, 120) : "";
    if (name.length < 2) return NextResponse.json({ error: "Add the name of who will collect.", code: "NAME_REQUIRED" }, { status: 400 });
    const phone = typeof body.phone === "string" ? toE164(body.phone) : null;
    if (!phone) return NextResponse.json({ error: "Enter all 9 digits, like 97 123 4567.", code: "PHONE_INVALID" }, { status: 400 });
    const payment = PAYMENTS.find((p) => p === body.payment);
    if (!payment) return NextResponse.json({ error: "Choose how you'll pay.", code: "PAYMENT_REQUIRED" }, { status: 400 });
    const collectBy = typeof body.collectBy === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.collectBy) ? body.collectBy : null;
    const note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 1000) : null;

    const orders = await placeOrders({
      customerId: user.id,
      lines: lines.map((line, i) => ({ ...line, price: prices[i] as number })),
      collectBy,
      name,
      phone,
      payment,
      note,
    });

    const placedAt = new Date().toISOString();
    // The orders are saved from here on. Nothing below may turn that into an
    // error, or the buyer is told to try again and places them twice.
    await Promise.all(
      orders.map(async (order) => {
        const ref = shortOrderId(order.id);
        // Closed now: name the time, since "within 1 hour" would be wrong.
        const limit = hourStartsLater(order.confirmBy) ? `by ${timeAndDay(order.confirmBy)}` : "within 1 hour";
        emitOrderStatusChanged({ orderId: order.id, customerId: user.id, shopOwnerId: order.shopOwnerId, status: "order_placed", deliveryMethod: "pickup", actorId: user.id });
        return Promise.all([
          createNotification({
            userId: order.shopOwnerId,
            type: "order",
            title: `New order ${ref}`,
            message: `${name} ordered ${plural(order.itemCount, "item")} for ${formatMoney(order.total)}, to collect and pay by ${PAY_WORDS[payment]}. Confirm it ${limit} or it cancels.`,
            pushMessage: `${plural(order.itemCount, "item")} for ${formatMoney(order.total)}. Confirm ${limit}.`,
            actionUrl: `/shop/orders/${order.id}`,
            relatedId: order.id,
          }),
          createNotification({
            userId: user.id,
            type: "order",
            title: `Order sent ${ref}`,
            message: `${order.shopName} has your order for ${formatMoney(order.total)}. We'll tell you when it's confirmed. You pay when you collect.`,
            actionUrl: `/customer/orders/${order.id}`,
            relatedId: order.id,
          }),
        ]);
      })
    ).catch((error) => console.error("Order notifications failed:", error));
    invalidateCache("analytics:");

    return NextResponse.json(
      { orders: orders.map(({ id, shopName, itemCount, total }) => ({ id, shopName, itemCount, total })), placedAt, collectBy },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof CartChangedError) {
      return NextResponse.json({ error: "Some items changed. Check them before you place your order.", code: "CART_CHANGED", check: error.check }, { status: 409 });
    }
    if (error instanceof CollectDayError) {
      return NextResponse.json({ error: "Choose another day to collect.", code: "COLLECT_DAY", check: error.check }, { status: 409 });
    }
    if (error instanceof Error && error.message === "checkout_inventory_conflict") {
      // Sold in the moment between the check and the order: show the cart as it is now.
      const check = lines ? await checkCart(lines).catch(() => null) : null;
      return NextResponse.json({ error: "Some items changed. Check them before you place your order.", code: "CART_CHANGED", check }, { status: 409 });
    }
    console.error("Checkout error:", error);
    return NextResponse.json({ error: "We couldn't place your order. Nothing was charged; try again." }, { status: 500 });
  }
}

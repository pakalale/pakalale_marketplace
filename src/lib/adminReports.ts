import { prisma } from "@/lib/prisma";
import { shortOrderId } from "@/lib/format";
import { createNotification } from "@/lib/notifications";

/**
 * The admin Reports page: order reports (Report a problem) and messages from
 * the Contact form, in one queue. Davy (17 Dec): reports only, no disputes or
 * automatic moderation yet.
 */

export const REASON_LABEL: Record<string, string> = {
  shop_closed: "The shop was closed",
  item_different: "The item was different from the photos",
  price_higher: "The price at pickup was higher",
  order_missing: "The shop didn't have my order",
  other: "Something else",
  contact_order: "Message: a problem with an order",
  contact_shop: "Message: a problem with a shop",
  contact_account: "Message: my account",
  contact_selling: "Message: selling on Pakalale",
  contact_other: "Message: something else",
};

export class ReportError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

const reporterName = (r: { firstName: string; lastName: string }) => `${r.firstName} ${r.lastName}`.trim() || "Someone";

export async function reportsList(status: "open" | "closed") {
  const rows = await prisma.report.findMany({
    where: { kind: "Report", status: status === "open" ? "Open" : "Closed" },
    // Urgent first, then the oldest, so nothing waits longest unseen.
    orderBy: status === "open" ? [{ isUrgent: "desc" }, { createdAt: "asc" }] : [{ decidedAt: "desc" }],
    take: 200,
    select: {
      id: true,
      reason: true,
      details: true,
      isUrgent: true,
      createdAt: true,
      orderId: true,
      reporter: { select: { firstName: true, lastName: true } },
      shop: { select: { name: true } },
    },
  });
  const [open, urgent] = await Promise.all([
    prisma.report.count({ where: { kind: "Report", status: "Open" } }),
    prisma.report.count({ where: { kind: "Report", status: "Open", isUrgent: true } }),
  ]);
  return {
    reports: rows.map((r) => ({
      id: r.id,
      title: REASON_LABEL[r.reason] ?? r.reason.replace(/_/g, " "),
      about: r.orderId ? `Order ${shortOrderId(r.orderId)}${r.shop ? ` at ${r.shop.name}` : ""}` : r.shop ? r.shop.name : "Contact form",
      by: reporterName(r.reporter),
      urgent: r.isUrgent,
      at: r.createdAt.toISOString(),
    })),
    counts: { open, urgent },
  };
}

export async function reportDetail(id: string) {
  const r = await prisma.report.findUnique({
    where: { id },
    select: {
      id: true,
      kind: true,
      reason: true,
      details: true,
      photos: true,
      isUrgent: true,
      status: true,
      createdAt: true,
      decision: true,
      decisionMessage: true,
      decidedAt: true,
      shopId: true,
      reporter: { select: { id: true, firstName: true, lastName: true } },
      decidedBy: { select: { firstName: true, lastName: true } },
      assignedTo: { select: { id: true, firstName: true, lastName: true } },
      order: {
        select: {
          id: true,
          status: true,
          total: true,
          createdAt: true,
          collectedAt: true,
          collectedPaymentMethod: true,
          customerName: true,
          items: { select: { productName: true, quantity: true, unitPrice: true } },
        },
      },
      shop: { select: { id: true, name: true, status: true, verifiedAt: true } },
    },
  });
  if (!r) return null;
  const [reporterOrders, reporterReports, shopReports, warnings] = await Promise.all([
    prisma.order.count({ where: { customerId: r.reporter.id } }),
    prisma.report.count({ where: { reporterId: r.reporter.id } }),
    r.shopId ? prisma.report.count({ where: { shopId: r.shopId, NOT: { id: r.id } } }) : Promise.resolve(0),
    r.shopId ? prisma.adminLog.count({ where: { targetId: r.shopId, action: "shop.warn" } }) : Promise.resolve(0),
  ]);
  return {
    id: r.id,
    title: REASON_LABEL[r.reason] ?? r.reason.replace(/_/g, " "),
    contact: r.reason.startsWith("contact_"),
    details: r.details,
    photos: r.photos,
    urgent: r.isUrgent,
    open: r.status === "Open",
    at: r.createdAt.toISOString(),
    reporter: { id: r.reporter.id, name: reporterName(r.reporter), orders: reporterOrders, reports: reporterReports },
    assignedTo: r.assignedTo ? { id: r.assignedTo.id, name: reporterName(r.assignedTo) } : null,
    decided: r.decidedAt ? { decision: r.decision, message: r.decisionMessage, at: r.decidedAt.toISOString(), by: r.decidedBy ? reporterName(r.decidedBy) : null } : null,
    order: r.order
      ? {
          id: r.order.id,
          ref: shortOrderId(r.order.id),
          status: r.order.status,
          total: Number(r.order.total),
          placedAt: r.order.createdAt.toISOString(),
          collectedAt: r.order.collectedAt?.toISOString() ?? null,
          paidWith: r.order.collectedPaymentMethod,
          items: r.order.items.map((i) => ({ name: i.productName, quantity: i.quantity, price: Number(i.unitPrice) })),
        }
      : null,
    shop: r.shop ? { id: r.shop.id, name: r.shop.name, verified: r.shop.status === "Verified", otherReports: shopReports, warnings } : null,
  };
}

type Action = { kind: "reply" | "close" | "warn" | "urgent" | "assign"; message?: string; urgent?: boolean; adminId: string };

/** Everything an admin can do to a report. The reporter hears what was decided, never who decided. */
export async function actOnReport(id: string, a: Action) {
  const r = await prisma.report.findUnique({
    where: { id },
    select: { id: true, status: true, reason: true, orderId: true, reporterId: true, shop: { select: { id: true, name: true, ownerId: true } } },
  });
  if (!r) throw new ReportError("Report not found", 404);
  const ref = r.orderId ? shortOrderId(r.orderId) : null;
  const message = (a.message ?? "").trim();
  const reporterUrl = r.orderId ? `/customer/orders/${r.orderId}` : "/customer/notifications";

  if (a.kind === "urgent") {
    await prisma.report.update({ where: { id }, data: { isUrgent: Boolean(a.urgent) } });
    return { label: a.urgent ? "marked urgent" : "no longer urgent" };
  }
  if (a.kind === "assign") {
    await prisma.report.update({ where: { id }, data: { assignedToId: a.adminId } });
    return { label: "assigned" };
  }
  if (r.status !== "Open") throw new ReportError("This report is already closed");
  if (message.length < 5) throw new ReportError("Write the message first");
  if (message.length > 2000) throw new ReportError("Keep it under 2,000 letters");

  if (a.kind === "warn") {
    if (!r.shop) throw new ReportError("This report isn't about a shop");
    await createNotification({
      userId: r.shop.ownerId,
      type: "shop",
      title: "A warning from Pakalale",
      message: ref ? `About order ${ref}: ${message}` : message,
      actionUrl: r.orderId ? `/shop/orders/${r.orderId}` : "/shop/my-shop",
      relatedId: r.id,
    });
    return { label: "shop warned", shop: r.shop };
  }

  // Reply keeps the report open; Close sends the last word and closes it.
  await createNotification({
    userId: r.reporterId,
    type: "system",
    title: a.kind === "close" ? (ref ? `About your report on order ${ref}` : "About your message to Pakalale") : "Pakalale Help replied",
    message,
    actionUrl: reporterUrl,
    relatedId: r.id,
  });
  if (a.kind === "close") {
    await prisma.report.update({
      where: { id },
      data: { status: "Closed", decision: "closed", decisionMessage: message, decidedById: a.adminId, decidedAt: new Date() },
    });
  } else {
    await prisma.report.update({ where: { id }, data: { decisionMessage: message } });
  }
  return { label: a.kind === "close" ? "closed" : "replied" };
}
